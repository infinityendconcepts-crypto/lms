"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant";
import { audit } from "@/lib/audit";
import { appUrl, sendEmail } from "@/lib/email";
import { notifyUsers } from "@/lib/notify";
import { logError } from "@/lib/log";
import { platformUsersWithPermission } from "@/lib/platform-access";
import { randomSuffix } from "@/lib/utils";
import {
  PLANS,
  addBillingInterval,
  currencyFor,
  isBillingInterval,
  isPaymentGateway,
  priceForInterval,
  type BillingInterval,
  type PaymentGateway,
  type PlanId,
} from "@/lib/plans";
import { getPlan } from "@/lib/plan-catalog";
import { normalizePromoCode, recordPromoRedemption, resolvePromo } from "@/lib/promos";
import { getBillingSettings, getPublicGatewaySettings } from "@/lib/billing-config";

function billingError(message: string): never {
  redirect(`/dashboard/billing?error=${encodeURIComponent(message)}`);
}

async function emailPlatformAdmins(input: {
  tenantId: string;
  subject: string;
  body: string;
}) {
  const admins = await platformUsersWithPermission("platform.billing.manage");
  await Promise.all(
    admins.map(async (admin) => {
      try {
        await sendEmail({
          to: admin.email,
          subject: input.subject,
          body: input.body,
          kind: "BILLING",
        });
      } catch (error) {
        await logError(
          `Failed to email platform admin about ${input.subject}`,
          { admin: admin.email, error: String(error) },
          input.tenantId
        );
      }
    })
  );
  return admins;
}

async function workspaceBillingRecipients(tenantId: string) {
  const memberships = await db.membership.findMany({
    where: { tenantId, status: "ACTIVE", role: { in: ["OWNER", "ADMIN"] } },
    select: { userId: true },
  });
  return memberships.map((membership) => membership.userId);
}

async function nextInvoiceNumber() {
  const now = new Date();
  const prefix = `INV-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = `${prefix}-${randomSuffix(6).toUpperCase()}`;
    const existing = await db.payment.findUnique({
      where: { invoiceNumber: candidate },
      select: { id: true },
    });
    if (!existing) return candidate;
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase()}`;
}

/**
 * Creates a pending payment request. A workspace can choose an enabled gateway
 * and recurrence period, but the subscription only becomes ACTIVE when a super
 * admin confirms that payment was received.
 */
export async function selectPlanAction(formData: FormData) {
  const ctx = await requireTenant("OWNER");
  const planId = String(formData.get("plan") ?? "") as PlanId;
  if (!(planId in PLANS)) billingError("Unknown plan");

  const [settings, gateways] = await Promise.all([
    getBillingSettings(),
    getPublicGatewaySettings(),
  ]);
  const rawInterval = String(formData.get("interval") ?? settings.defaultInterval);
  const interval: BillingInterval =
    isBillingInterval(rawInterval) &&
    (settings.allowIntervalSelection || rawInterval === settings.defaultInterval)
      ? rawInterval
      : settings.defaultInterval;

  const rawGateway = String(formData.get("gateway") ?? "");
  if (!isPaymentGateway(rawGateway) || !gateways[rawGateway].enabled) {
    billingError("Choose an enabled payment gateway or ask the platform team to configure one.");
  }
  const gateway: PaymentGateway = rawGateway;

  const plan = await getPlan(planId);
  const currency = currencyFor(ctx.tenant.currency);
  const code = normalizePromoCode(String(formData.get("promoCode") ?? ""));
  const { promo, error } = code
    ? await resolvePromo(code, plan, currency, interval)
    : { promo: undefined, error: undefined };
  if (error) billingError(error);

  const seats = plan.seats === null ? 999_999 : plan.seats + (promo?.seatBoost ?? 0);
  const now = new Date();
  const trialDays = promo?.trialDays && promo.trialDays > 0 ? promo.trialDays : 0;
  const effectivePrice = promo?.effectivePrice ?? priceForInterval(plan, currency, interval);
  const periodEnd = trialDays
    ? new Date(now.getTime() + trialDays * 86_400_000)
    : addBillingInterval(now, interval);

  await db.subscription.upsert({
    where: { tenantId: ctx.tenant.id },
    create: {
      tenantId: ctx.tenant.id,
      plan: plan.id,
      seats,
      status: trialDays ? "TRIALING" : "PENDING_PAYMENT",
      billingInterval: interval,
      paymentGateway: trialDays ? null : gateway,
      currentPeriodEnd: periodEnd,
      promoCode: promo?.code ?? null,
      effectivePrice,
    },
    update: {
      plan: plan.id,
      seats,
      status: trialDays ? "TRIALING" : "PENDING_PAYMENT",
      billingInterval: interval,
      paymentGateway: trialDays ? null : gateway,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: periodEnd,
      promoCode: promo?.code ?? null,
      effectivePrice,
    },
  });
  await db.tenant.update({
    where: { id: ctx.tenant.id },
    data: { trialEndsAt: trialDays ? periodEnd : null },
  });
  if (promo) await recordPromoRedemption(promo.id, ctx.tenant.id);

  if (trialDays) {
    await audit({
      tenantId: ctx.tenant.id,
      actorId: ctx.user.id,
      action: "billing.trial_started",
      target: plan.id,
      meta: { days: trialDays, promoCode: promo?.code ?? null, interval },
    });
    revalidatePath("/dashboard/billing");
    revalidatePath("/dashboard", "layout");
    redirect(`/dashboard/billing?upgraded=${plan.id}&trial=${trialDays}`);
  }

  const subscription = await db.subscription.findUniqueOrThrow({
    where: { tenantId: ctx.tenant.id },
    select: { id: true },
  });
  const invoiceNumber = await nextInvoiceNumber();
  await db.payment.create({
    data: {
      tenantId: ctx.tenant.id,
      subscriptionId: subscription.id,
      invoiceNumber,
      plan: plan.id,
      billingInterval: interval,
      gateway,
      amount: effectivePrice,
      currency,
      status: "PENDING",
      reference: invoiceNumber,
      checkoutUrl: gateways[gateway].checkoutUrl || null,
      note: String(formData.get("note") ?? "").trim().slice(0, 1_000) || null,
      dueAt: new Date(now.getTime() + settings.invoiceDueDays * 86_400_000),
    },
  });

  await emailPlatformAdmins({
    tenantId: ctx.tenant.id,
    subject: `Payment ${invoiceNumber} awaiting confirmation`,
    body: [
      `${ctx.tenant.name} requested the ${plan.name} plan via ${gateways[gateway].label}.`,
      `Amount: ${effectivePrice} ${currency} · invoice ${invoiceNumber}.`,
      `Review it in the platform billing desk: ${appUrl("/admin/billing")}`,
    ].join("\n"),
  });
  await notifyUsers({
    tenantId: ctx.tenant.id,
    recipientIds: await workspaceBillingRecipients(ctx.tenant.id),
    senderId: ctx.user.id,
    kind: "BILLING",
    title: `Payment ${invoiceNumber} is pending`,
    body: `${gateways[gateway].label} payment of ${effectivePrice} ${currency} was submitted. The plan activates after the platform team confirms receipt.`,
    emailSubject: `Payment ${invoiceNumber} is pending`,
    link: "/dashboard/billing",
  });

  await audit({
    tenantId: ctx.tenant.id,
    actorId: ctx.user.id,
    action: "billing.payment_submitted",
    target: invoiceNumber,
    meta: {
      plan: plan.id,
      gateway,
      interval,
      amount: effectivePrice,
      currency,
      promoCode: promo?.code ?? null,
    },
  });
  revalidatePath("/dashboard/billing");
  revalidatePath("/admin/billing");
  revalidatePath("/admin/dashboard");
  redirect(`/dashboard/billing?pending=${invoiceNumber}`);
}

export async function notifyPaymentAction(formData: FormData) {
  const ctx = await requireTenant("OWNER");
  const paymentId = String(formData.get("paymentId") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 1_000);
  const payment = await db.payment.findFirst({
    where: { id: paymentId, tenantId: ctx.tenant.id, status: "PENDING" },
  });
  if (!payment) billingError("Pending payment not found");

  if (note) await db.payment.update({ where: { id: payment.id }, data: { note } });
  await emailPlatformAdmins({
    tenantId: ctx.tenant.id,
    subject: `Payment reminder: ${payment.invoiceNumber}`,
    body: [
      `${ctx.user.name} asked the platform team to check payment ${payment.invoiceNumber}.`,
      note ? `Note: ${note}` : "No additional note was supplied.",
      `Review it here: ${appUrl("/admin/billing")}`,
    ].join("\n"),
  });
  await audit({
    tenantId: ctx.tenant.id,
    actorId: ctx.user.id,
    action: "billing.payment_reminder",
    target: payment.invoiceNumber,
    meta: { note: note || null },
  });
  revalidatePath("/dashboard/billing");
  revalidatePath("/admin/billing");
  redirect("/dashboard/billing?notified=1");
}

export async function cancelPendingPaymentAction(formData: FormData) {
  const ctx = await requireTenant("OWNER");
  const paymentId = String(formData.get("paymentId") ?? "");
  const payment = await db.payment.findFirst({
    where: { id: paymentId, tenantId: ctx.tenant.id, status: "PENDING" },
  });
  if (!payment) billingError("Pending payment not found");

  await db.$transaction([
    db.payment.update({
      where: { id: payment.id },
      data: { status: "REJECTED", adminNote: "Cancelled by the workspace" },
    }),
    db.subscription.updateMany({
      where: { tenantId: ctx.tenant.id },
      data: { status: "CANCELED", paymentGateway: null, cancelAtPeriodEnd: false },
    }),
  ]);
  await audit({
    tenantId: ctx.tenant.id,
    actorId: ctx.user.id,
    action: "billing.payment_cancelled",
    target: payment.invoiceNumber,
  });
  revalidatePath("/dashboard/billing");
  revalidatePath("/admin/billing");
  revalidatePath("/admin/dashboard");
  redirect("/dashboard/billing?canceled=1");
}

export async function cancelPlanAction(formData: FormData) {
  const ctx = await requireTenant("OWNER");
  const cancel = formData.get("cancel") === "1";
  await db.subscription.updateMany({
    where: { tenantId: ctx.tenant.id },
    data: { cancelAtPeriodEnd: cancel },
  });
  await audit({
    tenantId: ctx.tenant.id,
    actorId: ctx.user.id,
    action: cancel ? "billing.cancel_scheduled" : "billing.cancel_reversed",
  });
  revalidatePath("/dashboard/billing");
  redirect(`/dashboard/billing?${cancel ? "canceled" : "resumed"}=1`);
}
