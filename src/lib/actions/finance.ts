"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { getPlan, planExists } from "@/lib/plan-catalog";
import { addBillingInterval, isBillingInterval, isPaymentGateway } from "@/lib/plans";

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

function text(formData: FormData, key: string, max = 500) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function fail(message: string): never {
  redirect(`/admin/finance?tab=subscriptions&error=${encodeURIComponent(message)}`);
}

function done(message: string): never {
  revalidatePath("/admin/finance");
  revalidatePath("/admin/workspaces");
  revalidatePath("/admin/dashboard");
  redirect(`/admin/finance?tab=subscriptions&saved=${encodeURIComponent(message)}`);
}

function parseDate(raw: string) {
  const value = raw.trim();
  if (!value) return null;
  const parsed = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export async function updateFinanceSubscriptionAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.finance.manage");
  const tenantId = text(formData, "tenantId", 100);
  const planId = text(formData, "plan", 80);
  const statusRaw = text(formData, "status", 40);
  const intervalRaw = text(formData, "billingInterval", 20);
  const gatewayRaw = text(formData, "paymentGateway", 20);
  const seatsRaw = text(formData, "seats", 20);
  const renewsRaw = text(formData, "renewsOn", 40);

  if (!tenantId) fail("Workspace is required");
  if (!(await planExists(planId))) fail("Unknown plan");
  if (!isSubscriptionStatus(statusRaw)) fail("Unknown subscription status");
  if (!isBillingInterval(intervalRaw)) fail("Unknown billing interval");

  const tenant = await db.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
  if (!tenant) fail("Workspace not found");

  const plan = await getPlan(planId);
  const seats = seatsRaw ? Math.floor(Number(seatsRaw)) : (plan.seats ?? 999_999);
  if (!Number.isFinite(seats) || seats < 1 || seats > 1_000_000) {
    fail("Seats must be between 1 and 1000000");
  }
  const renewsOn = parseDate(renewsRaw);
  if (renewsRaw && !renewsOn) fail("Renewal date is not valid");
  const paymentGateway = isPaymentGateway(gatewayRaw) ? gatewayRaw : null;
  const cancelAtPeriodEnd = formData.get("cancelAtPeriodEnd") === "on";
  const existing = await db.subscription.findUnique({
    where: { tenantId },
    select: { currentPeriodEnd: true },
  });

  await db.subscription.upsert({
    where: { tenantId },
    create: {
      tenantId,
      plan: plan.id,
      seats,
      status: statusRaw,
      billingInterval: intervalRaw,
      paymentGateway,
      currentPeriodEnd: renewsOn ?? addBillingInterval(new Date(), intervalRaw),
      cancelAtPeriodEnd,
    },
    update: {
      plan: plan.id,
      seats,
      status: statusRaw,
      billingInterval: intervalRaw,
      paymentGateway,
      currentPeriodEnd: renewsOn ?? existing?.currentPeriodEnd ?? null,
      cancelAtPeriodEnd,
    },
  });

  await audit({
    tenantId,
    actorId: session.user.id,
    action: "admin.finance.subscription_updated",
    target: tenantId,
    meta: {
      plan: plan.id,
      status: statusRaw,
      billingInterval: intervalRaw,
      seats,
      paymentGateway,
      cancelAtPeriodEnd,
      currentPeriodEnd: renewsOn,
    },
  });
  done("Subscription updated");
}

export async function renewFinanceSubscriptionAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.finance.manage");
  const tenantId = text(formData, "tenantId", 100);
  const intervalRaw = text(formData, "billingInterval", 20);
  if (!tenantId) fail("Workspace is required");
  if (!isBillingInterval(intervalRaw)) fail("Unknown billing interval");

  const subscription = await db.subscription.findUnique({
    where: { tenantId },
    include: { tenant: { select: { name: true } } },
  });
  if (!subscription) fail("This workspace does not have a subscription yet");

  const now = new Date();
  const base =
    subscription.currentPeriodEnd && subscription.currentPeriodEnd.getTime() > now.getTime()
      ? subscription.currentPeriodEnd
      : now;
  const currentPeriodEnd = addBillingInterval(base, intervalRaw);

  await db.subscription.update({
    where: { tenantId },
    data: { status: "ACTIVE", currentPeriodEnd, cancelAtPeriodEnd: false },
  });
  await audit({
    tenantId,
    actorId: session.user.id,
    action: "admin.finance.subscription_renewed",
    target: tenantId,
    meta: {
      workspace: subscription.tenant.name,
      interval: intervalRaw,
      previousPeriodEnd: subscription.currentPeriodEnd,
      currentPeriodEnd,
    },
  });
  done(`Subscription renewed through ${currentPeriodEnd.toISOString().slice(0, 10)}`);
}
