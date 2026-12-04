"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireTenant, atLeast, type Role } from "@/lib/tenant";
import { createSession, getSession, requireUser, TENANT_COOKIE } from "@/lib/auth";
import { hashPassword, newToken, tokenHash } from "@/lib/password";
import { assertSeatAvailable } from "@/lib/usage";
import { audit } from "@/lib/audit";
import { appUrl, sendEmail } from "@/lib/email";
import { encryptSecret } from "@/lib/ai/crypto";
import {
  parseWorkspaceSmtp,
  withWorkspaceSmtp,
  type WorkspaceSmtpSettings,
} from "@/lib/tenant-settings";
import { withAcademicTerms, type AcademicTerm } from "@/lib/terms";
import { randomSuffix, slugify } from "@/lib/utils";
import { DEFAULT_CURRENCY, currencyFor, priceFor } from "@/lib/plans";
import { getBillingSettings } from "@/lib/billing-config";
import { getDefaultPlan, getPlan } from "@/lib/plan-catalog";
import { normalizePromoCode, recordPromoRedemption, resolvePromo } from "@/lib/promos";
import { isMonitorType, monitorType } from "@/lib/monitor";

const COOKIE = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 30 * 86400,
};

/** Member forms can send `returnTo` so staff tools keep their own page context. */
function memberRedirect(formData: FormData, query = ""): never {
  const raw = String(formData.get("returnTo") ?? "");
  const base =
    raw.startsWith("/dashboard/") && !raw.includes("//")
      ? raw
      : "/dashboard/settings?tab=members";
  if (!query) redirect(base);
  redirect(`${base}${base.includes("?") ? "&" : "?"}${query}`);
}

export async function switchTenantAction(tenantId: string) {
  const session = await requireUser();
  const membership = await db.membership.findUnique({
    where: { tenantId_userId: { tenantId, userId: session.user.id } },
  });
  if (!membership || membership.status !== "ACTIVE") throw new Error("Not a member");
  const jar = await cookies();
  jar.set(TENANT_COOKIE, tenantId, COOKIE);
  revalidatePath("/dashboard");
}

export async function updateWorkspaceAction(formData: FormData) {
  const ctx = await requireTenant("ADMIN");
  const name = String(formData.get("name") ?? "").trim();
  const headline = String(formData.get("headline") ?? "").trim();
  const about = String(formData.get("about") ?? "").trim();
  const website = String(formData.get("website") ?? "").trim();
  const currency = currencyFor(String(formData.get("currency") ?? ""));
  const rawColor = String(formData.get("brandColor") ?? "#4f46e5");
  const brandColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : "#4f46e5";

  if (name.length < 2) redirect("/dashboard/settings?error=Workspace+name+is+too+short");

  await db.tenant.update({
    where: { id: ctx.tenant.id },
    data: {
      name,
      headline: headline || null,
      about: about || null,
      website: website || null,
      brandColor,
      currency,
    },
  });
  if (currency !== ctx.tenant.currency) {
    await db.courseExpense.updateMany({
      where: { tenantId: ctx.tenant.id },
      data: { currency },
    });
  }
  await audit({ tenantId: ctx.tenant.id, actorId: ctx.user.id, action: "workspace.updated" });
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/settings?saved=1");
}

export async function updateAcademicTermsAction(formData: FormData) {
  const ctx = await requireTenant("ADMIN");
  const names = formData.getAll("termName").map((value) => String(value).trim());
  const starts = formData.getAll("termStart").map((value) => String(value).trim());
  const ends = formData.getAll("termEnd").map((value) => String(value).trim());
  const ids = formData.getAll("termId").map((value) => String(value).trim());
  const validDate = (value: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

  const terms: AcademicTerm[] = [];
  for (let index = 0; index < names.length; index += 1) {
    const name = names[index] ?? "";
    const start = starts[index] ?? "";
    const end = ends[index] ?? "";
    if (!name && !start && !end) continue;
    if (!name || !validDate(start) || !validDate(end) || start > end) {
      redirect("/dashboard/settings?error=Check+each+term+name+and+date+range");
    }
    terms.push({
      id: ids[index] || `term-${index + 1}`,
      name: name.slice(0, 60),
      start,
      end,
    });
  }

  if (terms.length === 0) {
    redirect("/dashboard/settings?error=Add+at+least+one+academic+term");
  }

  await db.tenant.update({
    where: { id: ctx.tenant.id },
    data: { settings: withAcademicTerms(ctx.tenant.settings, terms) },
  });
  await audit({ tenantId: ctx.tenant.id, actorId: ctx.user.id, action: "workspace.terms_updated" });
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/settings?saved=terms");
}

export async function updateWorkspaceEmailAction(formData: FormData) {
  const ctx = await requireTenant("ADMIN");
  const existing = parseWorkspaceSmtp(ctx.tenant.settings);

  const clear = formData.get("clearSmtp") === "on";
  const host = String(formData.get("smtpHost") ?? "").trim();
  const portRaw = String(formData.get("smtpPort") ?? "").trim();
  const port = portRaw ? Number(portRaw) : undefined;
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) {
    redirect("/dashboard/settings?tab=email&error=Invalid+SMTP+port");
  }
  const user = String(formData.get("smtpUser") ?? "").trim();
  const pass = String(formData.get("smtpPass") ?? "").trim();
  const from = String(formData.get("smtpFrom") ?? "").trim();
  const replyTo = String(formData.get("smtpReplyTo") ?? "").trim();

  let smtp: WorkspaceSmtpSettings | null = null;
  if (!clear) {
    smtp = {
      host: host || undefined,
      port,
      secure: host ? formData.get("smtpSecure") === "on" : undefined,
      user: user || undefined,
      passEnc: pass ? encryptSecret(pass) : existing?.passEnc,
      from: from || undefined,
      replyTo: replyTo || undefined,
    };
    if (!Object.values(smtp).some((value) => value !== undefined)) smtp = null;
  }

  await db.tenant.update({
    where: { id: ctx.tenant.id },
    data: { settings: withWorkspaceSmtp(ctx.tenant.settings, smtp) },
  });
  await audit({ tenantId: ctx.tenant.id, actorId: ctx.user.id, action: "workspace.email_updated" });
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/settings?tab=email&saved=1");
}

export async function testWorkspaceEmailAction() {
  const ctx = await requireTenant("ADMIN");
  await sendEmail({
    to: ctx.user.email,
    subject: `Test email from ${ctx.tenant.name}`,
    body: [
      `This is a test email for the ${ctx.tenant.name} workspace.`,
      "",
      "If it arrived, this workspace's email delivery is working.",
    ].join("\n"),
    tenantId: ctx.tenant.id,
    kind: "TEST",
  });
  redirect("/dashboard/settings?tab=email&emailTested=1");
}

export async function inviteMemberAction(formData: FormData) {
  const ctx = await requireTenant("ADMIN");
  const email = z.string().trim().toLowerCase().email().safeParse(formData.get("email"));
  const role = String(formData.get("role") ?? "STUDENT") as Role;
  const courseId = String(formData.get("courseId") ?? "") || null;
  const allowed: Role[] = ["ADMIN", "TEACHER", "MODERATOR", "MONITOR", "STUDENT"];
  const rawMonitorType = String(formData.get("monitorType") ?? "SPONSOR");
  const monitorOrganization = String(formData.get("monitorOrganization") ?? "").trim() || null;

  if (!email.success) memberRedirect(formData, "error=Enter+a+valid+email");
  if (!allowed.includes(role)) memberRedirect(formData, "error=Invalid+role");
  if (role === "MONITOR" && !isMonitorType(rawMonitorType)) {
    memberRedirect(formData, "error=Choose+a+valid+monitor+type");
  }
  if (monitorOrganization && monitorOrganization.length > 120) {
    memberRedirect(formData, "error=Organization+name+is+too+long");
  }

  const existingUser = await db.user.findUnique({ where: { email: email.data } });
  if (existingUser) {
    const existing = await db.membership.findUnique({
      where: { tenantId_userId: { tenantId: ctx.tenant.id, userId: existingUser.id } },
    });
    if (existing) {
      memberRedirect(formData, "error=That+person+is+already+a+member");
    }
  }

  if (role === "STUDENT") {
    try {
      await assertSeatAvailable(ctx.tenant.id);
    } catch (e) {
      redirect(
        `/dashboard/settings?tab=billing&error=${encodeURIComponent(
          e instanceof Error ? e.message : "Seat limit reached"
        )}`
      );
    }
  }

  let course = null;
  if (courseId) {
    course = await db.course.findFirst({ where: { id: courseId, tenantId: ctx.tenant.id } });
    if (!course) memberRedirect(formData, "error=Course+not+found");
  }

  await db.invitation.deleteMany({
    where: { tenantId: ctx.tenant.id, email: email.data, acceptedAt: null },
  });

  const token = newToken();
  await db.invitation.create({
    data: {
      tenantId: ctx.tenant.id,
      email: email.data,
      role,
      courseId: course?.id ?? null,
      ...(role === "MONITOR"
        ? {
            monitorType: monitorType(rawMonitorType),
            monitorOrganization,
          }
        : {}),
      invitedById: ctx.user.id,
      tokenHash: tokenHash(token),
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
    },
  });

  const link = appUrl(`/join/${token}`);
  await sendEmail({
    to: email.data,
    tenantId: ctx.tenant.id,
    kind: "INVITATION",
    subject: `${ctx.user.name} invited you to ${ctx.tenant.name}`,
    body: `You've been invited to join ${ctx.tenant.name} on Nkanyezi as ${role.toLowerCase()}.\n\nAccept your invitation:\n${link}\n\nThis link expires in 7 days.`,
  });
  await audit({
    tenantId: ctx.tenant.id,
    actorId: ctx.user.id,
    action: "member.invited",
    target: email.data,
    meta: { role, courseId },
  });

  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/staff");
  revalidatePath("/dashboard/monitor");
  revalidatePath("/dashboard/monitoring");
  memberRedirect(formData, `invited=${encodeURIComponent(email.data)}`);
}

export async function revokeInviteAction(formData: FormData) {
  const ctx = await requireTenant("ADMIN");
  const id = String(formData.get("invitationId") ?? "");
  await db.invitation.deleteMany({ where: { id, tenantId: ctx.tenant.id } });
  await audit({ tenantId: ctx.tenant.id, actorId: ctx.user.id, action: "invitation.revoked" });
  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/staff");
  revalidatePath("/dashboard/monitor");
  revalidatePath("/dashboard/monitoring");
  memberRedirect(formData);
}

export async function changeRoleAction(formData: FormData) {
  const ctx = await requireTenant("ADMIN");
  const membershipId = String(formData.get("membershipId") ?? "");
  const role = String(formData.get("role") ?? "") as Role;
  if (!["ADMIN", "TEACHER", "MODERATOR", "MONITOR", "STUDENT"].includes(role)) return;

  const target = await db.membership.findFirst({
    where: { id: membershipId, tenantId: ctx.tenant.id },
  });
  if (!target) return;
  if (target.role === "OWNER") return;
  if (target.userId === ctx.user.id) return;
  if (role === "ADMIN" && !atLeast(ctx.role, "OWNER") && target.role === "ADMIN") return;

  if (role === "MONITOR") {
    await db.membership.update({
      where: { id: target.id },
      data: {
        role,
        monitorType: monitorType(String(formData.get("monitorType") ?? "")),
        monitorOrganization: String(formData.get("monitorOrganization") ?? "").trim() || null,
      },
    });
  } else {
    // Monitor assignments and metadata are meaningless once the role changes.
    await db.$transaction([
      db.monitorAssignment.deleteMany({
        where: { tenantId: ctx.tenant.id, monitorId: target.id },
      }),
      db.membership.update({
        where: { id: target.id },
        data: { role, monitorType: null, monitorOrganization: null },
      }),
    ]);
  }

  await audit({
    tenantId: ctx.tenant.id,
    actorId: ctx.user.id,
    action: "member.role_changed",
    target: target.userId,
    meta: { from: target.role, role },
  });
  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/staff");
  revalidatePath("/dashboard/monitor");
  revalidatePath("/dashboard/monitoring");
  memberRedirect(formData, "saved=1");
}

export async function removeMemberAction(formData: FormData) {
  const ctx = await requireTenant("ADMIN");
  const membershipId = String(formData.get("membershipId") ?? "");
  const target = await db.membership.findFirst({
    where: { id: membershipId, tenantId: ctx.tenant.id },
    include: { user: true },
  });
  if (!target || target.role === "OWNER" || target.userId === ctx.user.id) return;

  const courses = await db.course.findMany({
    where: { tenantId: ctx.tenant.id },
    select: { id: true },
  });
  await db.$transaction([
    db.enrollment.deleteMany({
      where: { userId: target.userId, courseId: { in: courses.map((c) => c.id) } },
    }),
    db.membership.delete({ where: { id: target.id } }),
  ]);
  await audit({
    tenantId: ctx.tenant.id,
    actorId: ctx.user.id,
    action: "member.removed",
    target: target.user.email,
  });
  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/staff");
  revalidatePath("/dashboard/monitor");
  revalidatePath("/dashboard/monitoring");
  memberRedirect(formData, "removed=1");
}

export type JoinState = { error?: string } | null;

export async function acceptInviteAction(
  _prev: JoinState,
  formData: FormData
): Promise<JoinState> {
  const token = String(formData.get("token") ?? "");
  const invitation = await db.invitation.findUnique({
    where: { tokenHash: tokenHash(token) },
    include: { tenant: true },
  });
  if (!invitation || invitation.acceptedAt || invitation.expiresAt < new Date()) {
    return { error: "This invitation is invalid or has expired." };
  }

  const session = await getSession();
  let userId = "";
  const name = String(formData.get("name") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (session) {
    if (session.user.email !== invitation.email) {
      return { error: `This invite belongs to ${invitation.email}. Sign in with that account.` };
    }
    userId = session.user.id;
  } else {
    const existing = await db.user.findUnique({ where: { email: invitation.email } });
    if (existing) {
      return { error: "You already have an Nkanyezi account. Sign in, then reopen this invite link." };
    }
    if (name.length < 2) return { error: "Enter your full name." };
    if (password.length < 8) return { error: "Choose a password of at least 8 characters." };
    const user = await db.user.create({
      data: {
        name,
        email: invitation.email,
        passwordHash: await hashPassword(password),
      },
    });
    userId = user.id;
    await createSession(user.id);
  }

  try {
    if (invitation.role === "STUDENT") await assertSeatAvailable(invitation.tenantId);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "This workspace is full." };
  }

  const existingMembership = await db.membership.findUnique({
    where: { tenantId_userId: { tenantId: invitation.tenantId, userId } },
  });

  if (existingMembership) {
    if (!atLeast(existingMembership.role, invitation.role as Role)) {
      await db.membership.update({
        where: { id: existingMembership.id },
        data: {
          role: invitation.role,
          ...(invitation.role === "MONITOR"
            ? {
                monitorType: monitorType(invitation.monitorType),
                monitorOrganization: invitation.monitorOrganization,
              }
            : {}),
        },
      });
    }
  } else {
    await db.membership.create({
      data: {
        tenantId: invitation.tenantId,
        userId,
        role: invitation.role,
        status: "ACTIVE",
        ...(invitation.role === "MONITOR"
          ? {
              monitorType: monitorType(invitation.monitorType),
              monitorOrganization: invitation.monitorOrganization,
            }
          : {}),
      },
    });
  }

  if (invitation.courseId) {
    await db.enrollment.upsert({
      where: { courseId_userId: { courseId: invitation.courseId, userId } },
      create: {
        tenantId: invitation.tenantId,
        courseId: invitation.courseId,
        userId,
      },
      update: { status: "ACTIVE" },
    });
  }

  await db.invitation.update({
    where: { id: invitation.id },
    data: { acceptedAt: new Date() },
  });
  await audit({
    tenantId: invitation.tenantId,
    actorId: userId,
    action: "invitation.accepted",
    target: invitation.email,
  });

  const jar = await cookies();
  jar.set(TENANT_COOKIE, invitation.tenantId, COOKIE);
  revalidatePath("/dashboard", "layout");
  redirect(invitation.role === "MONITOR" ? "/dashboard/monitoring?joined=1" : "/dashboard?joined=1");
}

export async function createWorkspaceAction(formData: FormData) {
  const session = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  const kindRaw = String(formData.get("kind") ?? "SCHOOL");
  const kind = kindRaw === "TEACHER" ? "TEACHER" : kindRaw === "CRECHE" ? "CRECHE" : "SCHOOL";
  if (name.length < 2) redirect("/onboarding?error=1");

  const base = slugify(name) || "workspace";
  let slug = base;
  for (let i = 0; i < 5; i++) {
    const clash = await db.tenant.findUnique({ where: { slug } });
    if (!clash) break;
    slug = `${base}-${randomSuffix()}`;
  }
  const requestedPlan = String(formData.get("plan") ?? "").trim();
  const requested = requestedPlan ? await getPlan(requestedPlan) : null;
  const plan =
    requested && requested.id === requestedPlan && requested.isActive
      ? requested
      : await getDefaultPlan();
  const code = normalizePromoCode(String(formData.get("promoCode") ?? ""));
  const { promo, error } = code
    ? await resolvePromo(code, plan, DEFAULT_CURRENCY)
    : { promo: undefined, error: undefined };
  if (error) redirect(`/onboarding?error=${encodeURIComponent(error)}`);

  const billing = await getBillingSettings();
  const trialDays = promo?.trialDays && promo.trialDays > 0 ? promo.trialDays : billing.trialDays;
  const trialEndsAt = new Date(Date.now() + trialDays * 86_400_000);
  const seats = plan.seats === null ? 999_999 : plan.seats + (promo?.seatBoost ?? 0);
  const effectivePrice = promo?.effectivePrice ?? priceFor(plan, DEFAULT_CURRENCY);

  const tenant = await db.tenant.create({
    data: {
      name,
      slug,
      kind,
      brandColor: kind === "CRECHE" ? "#F97316" : "#4f46e5",
      headline:
        kind === "CRECHE"
          ? "A playful, child-friendly learning space on Nkanyezi LMS."
          : kind === "TEACHER"
            ? "Independent teaching workspace."
            : "A focused learning workspace on Nkanyezi LMS.",
      trialEndsAt,
      subscription: {
        create: {
          plan: plan.id,
          seats,
          status: "TRIALING",
          billingInterval: plan.billingInterval,
          currentPeriodEnd: trialEndsAt,
          promoCode: promo?.code ?? null,
          effectivePrice,
        },
      },
      memberships: { create: { userId: session.user.id, role: "OWNER" } },
    },
  });
  if (promo) await recordPromoRedemption(promo.id, tenant.id);
  await audit({
    tenantId: tenant.id,
    actorId: session.user.id,
    action: "workspace.created",
    meta: { plan: plan.id, promoCode: promo?.code ?? null },
  });
  const jar = await cookies();
  jar.set(TENANT_COOKIE, tenant.id, COOKIE);
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard");
}
