"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { audit } from "@/lib/audit";
import { notifyUsers } from "@/lib/notify";
import {
  BILLING_SETTINGS_KEY,
  PAYMENT_GATEWAYS_SETTING_KEY,
  encryptSecret,
  getBillingSettings,
  getStoredGatewaySettings,
  secretHint,
  type BillingSettings,
  type GatewaySettings,
} from "@/lib/billing-config";
import {
  PAYMENT_GATEWAYS,
  addBillingInterval,
  gatewayLabel,
  isBillingInterval,
} from "@/lib/plans";

function billingAdminError(message: string): never {
  redirect(`/admin/billing?error=${encodeURIComponent(message)}`);
}

function text(formData: FormData, key: string, max: number) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function optionalUrl(formData: FormData, key: string, label: string) {
  const raw = text(formData, key, 1_000);
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("bad protocol");
    return parsed.toString();
  } catch {
    billingAdminError(`${label} must be a valid http(s) URL`);
  }
}

export async function savePaymentGatewaysAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.billing.manage");
  const current = await getStoredGatewaySettings();
  const next = {} as GatewaySettings;

  for (const id of PAYMENT_GATEWAYS) {
    const prefix = id.toLowerCase();
    const newSecret = text(formData, `${prefix}_secret`, 500);
    next[id] = {
      enabled: formData.get(`${prefix}_enabled`) === "on",
      label: text(formData, `${prefix}_label`, 60) || current[id].label,
      instructions: text(formData, `${prefix}_instructions`, 1_000),
      account: text(formData, `${prefix}_account`, 500),
      checkoutUrl: optionalUrl(formData, `${prefix}_checkoutUrl`, `${id} checkout URL`),
      publicKey: text(formData, `${prefix}_publicKey`, 500),
      sandbox: formData.get(`${prefix}_sandbox`) === "on",
      secretEnc: newSecret ? encryptSecret(newSecret) : current[id].secretEnc,
      secretHint: newSecret ? secretHint(newSecret) : current[id].secretHint,
    };
  }

  await db.platformSetting.upsert({
    where: { key: PAYMENT_GATEWAYS_SETTING_KEY },
    create: { key: PAYMENT_GATEWAYS_SETTING_KEY, value: JSON.stringify(next) },
    update: { value: JSON.stringify(next) },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.payment_gateways.updated",
    target: PAYMENT_GATEWAYS_SETTING_KEY,
    meta: { enabled: PAYMENT_GATEWAYS.filter((id) => next[id].enabled) },
  });
  revalidatePath("/admin/billing");
  revalidatePath("/dashboard/billing");
  redirect("/admin/billing?saved=Payment+gateways+saved");
}

export async function saveBillingSettingsAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.billing.manage");
  const current = await getBillingSettings();
  const rawTrialDays = text(formData, "trialDays", 10);
  const rawDueDays = text(formData, "invoiceDueDays", 10);
  const trialDays = rawTrialDays ? Number(rawTrialDays) : current.trialDays;
  const invoiceDueDays = rawDueDays ? Number(rawDueDays) : current.invoiceDueDays;
  const rawInterval = text(formData, "defaultInterval", 20);
  if (!Number.isInteger(trialDays) || trialDays < 1 || trialDays > 365) {
    billingAdminError("Trial days must be between 1 and 365");
  }
  if (!Number.isInteger(invoiceDueDays) || invoiceDueDays < 1 || invoiceDueDays > 90) {
    billingAdminError("Payment due days must be between 1 and 90");
  }
  if (!isBillingInterval(rawInterval)) billingAdminError("Unknown billing interval");

  const value: BillingSettings = {
    trialDays,
    invoiceDueDays,
    defaultInterval: rawInterval,
    allowIntervalSelection: formData.get("allowIntervalSelection") === "on",
  };
  await db.platformSetting.upsert({
    where: { key: BILLING_SETTINGS_KEY },
    create: { key: BILLING_SETTINGS_KEY, value: JSON.stringify(value) },
    update: { value: JSON.stringify(value) },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.billing_settings.updated",
    target: BILLING_SETTINGS_KEY,
    meta: value,
  });
  revalidatePath("/admin/billing");
  revalidatePath("/dashboard/billing");
  revalidatePath("/dashboard");
  revalidatePath("/");
  redirect("/admin/billing?saved=Recurring+billing+saved");
}

export async function reviewPaymentAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.billing.manage");
  const paymentId = text(formData, "paymentId", 100);
  const decision = text(formData, "decision", 20);
  if (decision !== "CONFIRMED" && decision !== "REJECTED") {
    billingAdminError("Unknown payment decision");
  }
  const note = text(formData, "note", 1_000);

  const payment = await db.payment.findUnique({
    where: { id: paymentId },
    include: {
      tenant: { select: { id: true, name: true, currency: true } },
      subscription: { select: { id: true } },
    },
  });
  if (!payment) billingAdminError("Payment not found");
  if (payment.status !== "PENDING") billingAdminError("That payment was already reviewed");

  const interval = isBillingInterval(payment.billingInterval) ? payment.billingInterval : "MONTHLY";
  const confirmed = decision === "CONFIRMED";
  const now = new Date();

  await db.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: decision,
        paidAt: confirmed ? now : null,
        reviewedById: session.user.id,
        adminNote: note || null,
      },
    });
    await tx.subscription.update({
      where: { id: payment.subscriptionId },
      data: confirmed
        ? {
            status: "ACTIVE",
            billingInterval: interval,
            paymentGateway: payment.gateway,
            effectivePrice: payment.amount,
            currentPeriodEnd: addBillingInterval(now, interval),
            cancelAtPeriodEnd: false,
          }
        : { status: "PAST_DUE" },
    });
    if (confirmed) {
      await tx.tenant.update({
        where: { id: payment.tenantId },
        data: { trialEndsAt: null },
      });
    }
  });

  const memberships = await db.membership.findMany({
    where: { tenantId: payment.tenantId, status: "ACTIVE", role: { in: ["OWNER", "ADMIN"] } },
    select: { userId: true },
  });
  await notifyUsers({
    tenantId: payment.tenantId,
    recipientIds: memberships.map((membership) => membership.userId),
    senderId: session.user.id,
    kind: "BILLING",
    title: confirmed
      ? `Payment ${payment.invoiceNumber} confirmed`
      : `Payment ${payment.invoiceNumber} needs attention`,
    body: confirmed
      ? `We received your ${gatewayLabel(payment.gateway)} payment for ${payment.invoiceNumber}. Your subscription is active through ${addBillingInterval(now, interval).toISOString().slice(0, 10)}.`
      : `We could not confirm ${payment.invoiceNumber}. ${note || "Update your payment and try again."}`,
    emailSubject: confirmed
      ? `Payment confirmed: ${payment.invoiceNumber}`
      : `Payment needs attention: ${payment.invoiceNumber}`,
    link: "/dashboard/billing",
  });

  await audit({
    tenantId: payment.tenantId,
    actorId: session.user.id,
    action: confirmed ? "billing.payment.confirmed" : "billing.payment.rejected",
    target: payment.invoiceNumber,
    meta: { gateway: payment.gateway, amount: payment.amount, note: note || null },
  });
  revalidatePath("/admin/billing");
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/logs");
  revalidatePath("/dashboard/billing");
  revalidatePath(`/dashboard/notifications`);
  redirect(
    confirmed
      ? `/admin/billing?saved=Payment+${encodeURIComponent(payment.invoiceNumber)}+confirmed`
      : `/admin/billing?saved=Payment+${encodeURIComponent(payment.invoiceNumber)}+rejected`
  );
}

export async function deletePaymentAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.billing.manage");
  const paymentId = text(formData, "paymentId", 100);
  const payment = await db.payment.findUnique({
    where: { id: paymentId },
    select: { id: true, invoiceNumber: true, status: true },
  });
  if (!payment) billingAdminError("Payment not found");
  if (payment.status === "PENDING") billingAdminError("Review the payment before deleting it");

  await db.payment.delete({ where: { id: payment.id } });
  await audit({
    actorId: session.user.id,
    action: "billing.payment.deleted",
    target: payment.invoiceNumber,
  });
  revalidatePath("/admin/billing");
  redirect("/admin/billing?saved=Payment+record+deleted");
}
