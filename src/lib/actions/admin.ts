"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { audit } from "@/lib/audit";
import {
  CURRENCIES,
  PLANS,
  addBillingInterval,
  currencyFor,
  isBillingInterval,
  isPaymentGateway,
  type Currency,
  type PlanId,
  type PlanOverrides,
} from "@/lib/plans";
import { getBillingSettings } from "@/lib/billing-config";
import { getPlan, PLAN_SETTING_KEY } from "@/lib/plan-catalog";
import { PROMO_KINDS, normalizePromoCode } from "@/lib/promos";
import { nowMs, randomSuffix, slugify } from "@/lib/utils";

const SUBSCRIPTION_STATUSES = [
  "TRIALING",
  "ACTIVE",
  "PENDING_PAYMENT",
  "PAST_DUE",
  "CANCELED",
] as const;
type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

function isSubscriptionStatus(value: string): value is SubscriptionStatus {
  return (SUBSCRIPTION_STATUSES as readonly string[]).includes(value);
}

function parseAdminDate(raw: string) {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  const parsed = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export async function createAdminWorkspaceAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.workspaces.manage");

  const name = String(formData.get("name") ?? "").trim();
  const slugRaw = String(formData.get("slug") ?? "").trim();
  const kindRaw = String(formData.get("kind") ?? "SCHOOL");
  const kind = kindRaw === "TEACHER" ? "TEACHER" : kindRaw === "CRECHE" ? "CRECHE" : "SCHOOL";
  const planId = String(formData.get("plan") ?? "") as PlanId;
  const statusRaw = String(formData.get("status") ?? "TRIALING");
  const ownerEmail = String(formData.get("ownerEmail") ?? "").trim().toLowerCase();
  const currency = currencyFor(String(formData.get("currency") ?? ""));
  const hasCustomSlug = slugRaw.length > 0;

  if (name.length < 2 || name.length > 80) redirect("/admin/workspaces?error=Workspace+name+must+be+2-80+characters");
  if (!(planId in PLANS)) redirect("/admin/workspaces?error=Unknown+plan");
  if (!isSubscriptionStatus(statusRaw)) redirect("/admin/workspaces?error=Unknown+subscription+status");
  if (statusRaw === "PENDING_PAYMENT") {
    redirect("/admin/workspaces?error=Create+pending+payments+from+workspace+billing");
  }
  if (ownerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
    redirect("/admin/workspaces?error=Owner+email+is+not+valid");
  }

  const baseSlug = slugify(hasCustomSlug ? slugRaw : name) || "workspace";
  let slug = baseSlug;
  if (hasCustomSlug) {
    if (await db.tenant.findUnique({ where: { slug }, select: { id: true } })) {
      redirect("/admin/workspaces?error=That+workspace+slug+is+already+in+use");
    }
  } else {
    let unique = false;
    for (let i = 0; i < 5 && !unique; i += 1) {
      const clash = await db.tenant.findUnique({ where: { slug }, select: { id: true } });
      if (!clash) {
        unique = true;
        break;
      }
      slug = `${baseSlug}-${randomSuffix()}`;
    }
    if (!unique) slug = `${baseSlug}-${randomSuffix(8)}`;
  }

  const owner = ownerEmail
    ? await db.user.findUnique({ where: { email: ownerEmail }, select: { id: true, email: true } })
    : { id: session.user.id, email: session.user.email };
  if (!owner) redirect("/admin/workspaces?error=No+user+found+with+that+owner+email");

  const [plan, billing] = await Promise.all([getPlan(planId), getBillingSettings()]);
  const startsAt = nowMs();
  const trialEndsAt =
    statusRaw === "TRIALING" ? new Date(startsAt + billing.trialDays * 86_400_000) : null;
  const currentPeriodEnd =
    statusRaw === "TRIALING"
      ? trialEndsAt
      : addBillingInterval(new Date(startsAt), plan.billingInterval);

  const tenant = await db.tenant.create({
    data: {
      name: name.slice(0, 80),
      slug,
      kind,
      brandColor: kind === "CRECHE" ? "#F97316" : "#4f46e5",
      currency,
      headline:
        kind === "TEACHER"
          ? "Independent teaching workspace."
          : kind === "CRECHE"
            ? "A playful, child-friendly learning space on Nkanyezi LMS."
            : "A focused learning workspace on Nkanyezi LMS.",
      trialEndsAt,
      subscription: {
        create: {
          plan: plan.id,
          seats: plan.seats ?? 999_999,
          status: statusRaw,
          billingInterval: plan.billingInterval,
          currentPeriodEnd,
        },
      },
      memberships: {
        create: { userId: owner.id, role: "OWNER", status: "ACTIVE" },
      },
    },
  });

  await audit({
    tenantId: tenant.id,
    actorId: session.user.id,
    action: "admin.workspace.created",
    target: tenant.id,
    meta: { name: tenant.name, slug, plan: plan.id, status: statusRaw, owner: owner.email },
  });
  revalidatePath("/admin/workspaces");
  redirect(`/admin/workspaces?saved=Workspace+${encodeURIComponent(name)}+created`);
}

export async function updateWorkspaceAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.workspaces.manage");
  const tenantId = String(formData.get("tenantId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const slug = slugify(String(formData.get("slug") ?? ""));
  const kind = String(formData.get("kind") ?? "SCHOOL") === "TEACHER" ? "TEACHER" : "SCHOOL";
  const brandRaw = String(formData.get("brandColor") ?? "").trim();
  const brandColor = /^#[0-9a-fA-F]{6}$/.test(brandRaw) ? brandRaw : "#4f46e5";
  const headline = String(formData.get("headline") ?? "").trim() || null;
  const currency = currencyFor(String(formData.get("currency") ?? ""));

  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, currency: true },
  });
  if (!tenant) redirect("/admin/workspaces?error=Workspace+not+found");
  if (name.length < 2 || name.length > 80 || !slug) {
    redirect("/admin/workspaces?error=Name+and+slug+are+required");
  }
  const slugClash = await db.tenant.findFirst({
    where: { slug, id: { not: tenantId } },
    select: { id: true },
  });
  if (slugClash) redirect("/admin/workspaces?error=That+workspace+slug+is+already+in+use");

  await db.tenant.update({
    where: { id: tenantId },
    data: { name: name.slice(0, 80), slug, kind, brandColor, headline, currency },
  });
  if (currency !== tenant.currency) {
    await db.courseExpense.updateMany({ where: { tenantId }, data: { currency } });
  }
  await audit({
    tenantId,
    actorId: session.user.id,
    action: "admin.workspace.updated",
    target: tenantId,
    meta: { name, slug, kind, currency },
  });
  revalidatePath("/admin/workspaces");
  redirect("/admin/workspaces?saved=Workspace+details+updated");
}

export async function updateSubscriptionAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.workspaces.manage");
  const tenantId = String(formData.get("tenantId") ?? "");
  const planId = String(formData.get("plan") ?? "") as PlanId;
  const statusRaw = String(formData.get("status") ?? "ACTIVE");
  if (!(planId in PLANS)) redirect("/admin/workspaces?error=Unknown+plan");
  if (!isSubscriptionStatus(statusRaw)) redirect("/admin/workspaces?error=Unknown+subscription+status");

  const tenant = await db.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
  if (!tenant) redirect("/admin/workspaces?error=Workspace+not+found");

  const plan = await getPlan(planId);
  const seatsRaw = String(formData.get("seats") ?? "").trim();
  const seats = seatsRaw ? Math.floor(Number(seatsRaw)) : (plan.seats ?? 999_999);
  if (!Number.isFinite(seats) || seats < 1 || seats > 1_000_000) {
    redirect("/admin/workspaces?error=Seats+must+be+between+1+and+1000000");
  }
  const renewsRaw = String(formData.get("renewsOn") ?? "");
  const parsedRenews = parseAdminDate(renewsRaw);
  if (renewsRaw && !parsedRenews) redirect("/admin/workspaces?error=Renewal+date+is+not+valid");
  const intervalRaw = String(formData.get("billingInterval") ?? plan.billingInterval);
  const billingInterval = isBillingInterval(intervalRaw) ? intervalRaw : plan.billingInterval;
  const gatewayRaw = String(formData.get("paymentGateway") ?? "");
  const paymentGateway = isPaymentGateway(gatewayRaw) ? gatewayRaw : null;
  const cancelAtPeriodEnd = formData.get("cancelAtPeriodEnd") === "on";

  await db.subscription.upsert({
    where: { tenantId },
    create: {
      tenantId,
      plan: plan.id,
      seats,
      status: statusRaw,
      billingInterval,
      paymentGateway,
      currentPeriodEnd: parsedRenews ?? addBillingInterval(new Date(nowMs()), billingInterval),
      cancelAtPeriodEnd,
    },
    update: {
      plan: plan.id,
      seats,
      status: statusRaw,
      billingInterval,
      paymentGateway,
      currentPeriodEnd: parsedRenews,
      cancelAtPeriodEnd,
    },
  });

  await audit({
    tenantId,
    actorId: session.user.id,
    action: "admin.subscription.managed",
    target: tenantId,
    meta: { plan: plan.id, seats, status: statusRaw, billingInterval, paymentGateway, cancelAtPeriodEnd },
  });
  revalidatePath("/admin/workspaces");
  redirect("/admin/workspaces?saved=Subscription+details+updated");
}

export async function toggleTenantSuspendedAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.workspaces.manage");
  const tenantId = String(formData.get("tenantId") ?? "");
  const tenant = await db.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) redirect("/admin/workspaces?error=Workspace+not+found");

  await db.tenant.update({
    where: { id: tenantId },
    data: { suspended: !tenant.suspended },
  });
  await audit({
    tenantId,
    actorId: session.user.id,
    action: tenant.suspended ? "admin.tenant.unsuspended" : "admin.tenant.suspended",
    target: tenantId,
    meta: { name: tenant.name },
  });
  revalidatePath("/admin/workspaces");
  redirect(`/admin/workspaces?saved=${tenant.suspended ? "Workspace+restored" : "Workspace+suspended"}`);
}

export async function updateTenantPlanAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.workspaces.manage");
  const tenantId = String(formData.get("tenantId") ?? "");
  const planId = String(formData.get("plan") ?? "") as PlanId;
  const status = String(formData.get("status") ?? "ACTIVE");
  if (!(planId in PLANS)) redirect("/admin/workspaces?error=Unknown+plan");
  if (!isSubscriptionStatus(status)) redirect("/admin/workspaces?error=Unknown+subscription+status");

  const [plan, existing] = await Promise.all([
    getPlan(planId),
    db.subscription.findUnique({
      where: { tenantId },
      select: { seats: true, billingInterval: true },
    }),
  ]);
  const seats = plan.seats ?? existing?.seats ?? 999_999;
  await db.subscription.upsert({
    where: { tenantId },
    create: {
      tenantId,
      plan: plan.id,
      seats,
      status,
      billingInterval: plan.billingInterval,
      currentPeriodEnd: addBillingInterval(new Date(), plan.billingInterval),
    },
    update: {
      plan: plan.id,
      seats,
      status,
      billingInterval: plan.billingInterval,
    },
  });
  await audit({
    tenantId,
    actorId: session.user.id,
    action: "admin.subscription.updated",
    target: tenantId,
    meta: { plan: plan.id, status },
  });
  revalidatePath("/admin/workspaces");
  redirect("/admin/workspaces?saved=Subscription+updated");
}

export async function extendTrialAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.workspaces.manage");
  const tenantId = String(formData.get("tenantId") ?? "");
  const days = Number(formData.get("days") ?? 14);
  const tenant = await db.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) redirect("/admin/workspaces?error=Workspace+not+found");

  const base = tenant.trialEndsAt && tenant.trialEndsAt.getTime() > Date.now() ? tenant.trialEndsAt : new Date();
  const trialEndsAt = new Date(base.getTime() + Math.max(1, days) * 86_400_000);
  await db.tenant.update({ where: { id: tenantId }, data: { trialEndsAt } });
  await db.subscription.updateMany({
    where: { tenantId, status: "TRIALING" },
    data: { currentPeriodEnd: trialEndsAt },
  });
  await audit({
    tenantId,
    actorId: session.user.id,
    action: "admin.trial.extended",
    target: tenantId,
    meta: { days, trialEndsAt },
  });
  revalidatePath("/admin/workspaces");
  redirect(`/admin/workspaces?saved=Trial+extended+${days}+days`);
}

export async function toggleSuperAdminAction(formData: FormData) {
  const { session, access } = await requirePlatformAdmin("platform.team.manage");
  const userId = String(formData.get("userId") ?? "");
  if (!access.isSuperAdmin) {
    redirect("/admin/team?tab=members&error=Only+a+platform+owner+can+change+super+admin+access");
  }
  if (userId === session.user.id) redirect("/admin/team?tab=members&error=You+cannot+change+your+own+super+admin+access");

  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) redirect("/admin/team?tab=members&error=User+not+found");

  await db.user.update({ where: { id: userId }, data: { isSuperAdmin: !user.isSuperAdmin } });
  await audit({
    actorId: session.user.id,
    action: user.isSuperAdmin ? "admin.superadmin.revoked" : "admin.superadmin.granted",
    target: userId,
    meta: { email: user.email },
  });
  revalidatePath("/admin/team");
  revalidatePath("/admin/dashboard");
  redirect("/admin/team?tab=members&saved=Super+admin+access+updated");
}

const PLAN_IDS = Object.keys(PLANS) as PlanId[];

function adminNumber(formData: FormData, key: string, fallback: number) {
  const raw = String(formData.get(key) ?? "").trim();
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function adminLimit(formData: FormData, key: string, fallback: number | null) {
  const raw = String(formData.get(key) ?? "").trim().toLowerCase();
  if (!raw) return fallback;
  if (raw === "unlimited" || raw === "-1") return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback;
}

/** Replace the stored plan overrides. Built-in plans remain the fallback. */
export async function savePlanDefinitionsAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.plans.manage");

  const overrides: PlanOverrides = {};
  for (const id of PLAN_IDS) {
    const name = String(formData.get(`${id}_name`) ?? "").trim().slice(0, 60);
    const tagline = String(formData.get(`${id}_tagline`) ?? "").trim().slice(0, 240);
    if (!name || !tagline) redirect("/admin/plans?error=Plan+name+and+tagline+are+required");

    const prices: Partial<Record<Currency, number>> = {};
    for (const code of CURRENCIES) {
      const raw = String(formData.get(`${id}_price_${code}`) ?? "").trim();
      if (!raw) continue;
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0 || value > 1_000_000) {
        redirect(`/admin/plans?error=Invalid+${code}+price+for+${id}`);
      }
      prices[code] = value;
    }

    const features = String(formData.get(`${id}_features`) ?? "")
      .split("\n")
      .map((line) => line.trim().slice(0, 160))
      .filter(Boolean)
      .slice(0, 12);
    if (features.length === 0) redirect(`/admin/plans?error=${id}+needs+at+least+one+feature`);

    const intervalRaw = String(formData.get(`${id}_billingInterval`) ?? PLANS[id].billingInterval);
    if (!isBillingInterval(intervalRaw)) redirect(`/admin/plans?error=Invalid+billing+interval+for+${id}`);
    overrides[id] = {
      name,
      tagline,
      price: adminNumber(formData, `${id}_price`, PLANS[id].price),
      prices,
      billingInterval: intervalRaw,
      seats: adminLimit(formData, `${id}_seats`, PLANS[id].seats),
      courses: adminLimit(formData, `${id}_courses`, PLANS[id].courses),
      storageMb: Math.max(1, Math.floor(adminNumber(formData, `${id}_storageMb`, PLANS[id].storageMb))),
      customBranding: formData.get(`${id}_customBranding`) === "on",
      api: formData.get(`${id}_api`) === "on",
      sso: formData.get(`${id}_sso`) === "on",
      features,
    };
  }

  // Reject anything that would fail the read-time validator before persisting.
  const validated = z
    .object({
      name: z.string().min(1).max(60),
      tagline: z.string().max(240),
      price: z.number().min(0).max(1_000_000),
      prices: z.record(z.string(), z.number().min(0).max(1_000_000)),
      billingInterval: z.enum(["MONTHLY", "QUARTERLY", "ANNUAL"]),
      seats: z.number().int().min(1).max(10_000_000).nullable(),
      courses: z.number().int().min(1).max(10_000_000).nullable(),
      storageMb: z.number().int().min(1).max(10_000_000),
      customBranding: z.boolean(),
      api: z.boolean(),
      sso: z.boolean(),
      features: z.array(z.string().min(1).max(160)).max(12),
    })
    .safeParse(overrides.GROWTH);
  if (!validated.success) redirect("/admin/plans?error=Plan+details+are+not+valid");

  await db.platformSetting.upsert({
    where: { key: PLAN_SETTING_KEY },
    create: { key: PLAN_SETTING_KEY, value: JSON.stringify(overrides) },
    update: { value: JSON.stringify(overrides) },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.plans.updated",
    target: PLAN_SETTING_KEY,
    meta: { plans: PLAN_IDS },
  });
  revalidatePath("/admin/plans");
  revalidatePath("/dashboard/billing");
  revalidatePath("/");
  redirect("/admin/plans?saved=Plans+updated");
}

export async function createPromoCodeAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.plans.manage");
  const code = normalizePromoCode(String(formData.get("code") ?? ""));
  const planRaw = String(formData.get("planId") ?? "").trim();
  const kind = String(formData.get("kind") ?? "PERCENT");
  const value = Number(formData.get("value"));
  const planId = planRaw && planRaw in PLANS ? (planRaw as PlanId) : null;
  const trialDaysRaw = String(formData.get("trialDays") ?? "").trim();
  const seatBoostRaw = String(formData.get("seatBoost") ?? "").trim();
  const maxRaw = String(formData.get("maxRedemptions") ?? "").trim();
  const expiresRaw = String(formData.get("expiresAt") ?? "").trim();
  const expiresAt = parseAdminDate(expiresRaw);

  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) redirect("/admin/plans?error=Promo+codes+use+3-32+letters%2C+numbers%2C+_or+-");
  if (!(PROMO_KINDS as readonly string[]).includes(kind)) redirect("/admin/plans?error=Unknown+promo+type");
  if (!Number.isFinite(value) || value <= 0 || (kind === "PERCENT" && value > 100)) {
    redirect("/admin/plans?error=Invalid+promo+value");
  }
  if (expiresRaw && !expiresAt) redirect("/admin/plans?error=Promo+expiry+date+is+not+valid");
  if (planRaw && !planId) redirect("/admin/plans?error=Unknown+plan+for+promo");

  const optionalInt = (raw: string, max: number) => {
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= max ? Math.floor(parsed) : null;
  };

  if (await db.promoCode.findUnique({ where: { code }, select: { id: true } })) {
    redirect("/admin/plans?error=That+promo+code+already+exists");
  }

  await db.promoCode.create({
    data: {
      code,
      planId,
      kind,
      value,
      trialDays: optionalInt(trialDaysRaw, 365),
      seatBoost: optionalInt(seatBoostRaw, 100_000),
      maxRedemptions: maxRaw ? optionalInt(maxRaw, 1_000_000) : null,
      expiresAt,
      active: formData.get("active") === "on",
      createdById: session.user.id,
    },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.promo.created",
    target: code,
    meta: { planId, kind, value },
  });
  revalidatePath("/admin/plans");
  redirect(`/admin/plans?saved=Promo+${encodeURIComponent(code)}+created`);
}

export async function togglePromoCodeAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.plans.manage");
  const id = String(formData.get("promoId") ?? "");
  const promo = await db.promoCode.findUnique({ where: { id } });
  if (!promo) redirect("/admin/plans?error=Promo+not+found");

  await db.promoCode.update({ where: { id }, data: { active: !promo.active } });
  await audit({
    actorId: session.user.id,
    action: promo.active ? "admin.promo.paused" : "admin.promo.activated",
    target: promo.code,
  });
  revalidatePath("/admin/plans");
  redirect("/admin/plans?saved=Promo+status+updated");
}

export async function deletePromoCodeAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.plans.manage");
  const id = String(formData.get("promoId") ?? "");
  const promo = await db.promoCode.findUnique({ where: { id }, select: { code: true } });
  if (!promo) redirect("/admin/plans?error=Promo+not+found");

  await db.promoCode.delete({ where: { id } });
  await audit({ actorId: session.user.id, action: "admin.promo.deleted", target: promo.code });
  revalidatePath("/admin/plans");
  redirect("/admin/plans?saved=Promo+deleted");
}

export async function saveSystemRibbonAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.plans.manage");
  const enabled = formData.get("enabled") === "on";
  const message = String(formData.get("message") ?? "").trim().slice(0, 500);
  const toneRaw = String(formData.get("tone") ?? "info");
  const tone = toneRaw === "warning" || toneRaw === "success" ? toneRaw : "info";
  const linkLabel = String(formData.get("linkLabel") ?? "").trim().slice(0, 80);
  const linkHref = String(formData.get("linkHref") ?? "").trim().slice(0, 500);

  const value = JSON.stringify({
    enabled: enabled && message.length > 0,
    message,
    tone,
    ...(linkLabel ? { linkLabel } : {}),
    ...(linkHref ? { linkHref } : {}),
  });

  await db.platformSetting.upsert({
    where: { key: "system_ribbon" },
    create: { key: "system_ribbon", value },
    update: { value },
  });
  await audit({
    actorId: session.user.id,
    action: enabled && message ? "admin.system_ribbon.updated" : "admin.system_ribbon.cleared",
    target: "system_ribbon",
    meta: { enabled: enabled && message.length > 0, tone },
  });
  revalidatePath("/");
  revalidatePath("/admin/plans");
  revalidatePath("/dashboard");
  redirect(enabled && message ? "/admin/plans?saved=System+update+ribbon+saved" : "/admin/plans?saved=System+update+ribbon+cleared");
}
