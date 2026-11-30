import "server-only";

import { db } from "@/lib/db";
import { getPlanCatalog } from "@/lib/plan-catalog";
import {
  BILLING_INTERVAL_MONTHS,
  CURRENCY_LABELS,
  DEFAULT_CURRENCY,
  currencyFor,
  isBillingInterval,
  PLANS,
  priceFor,
  type Currency,
} from "@/lib/plans";
import { formatMoney } from "@/lib/utils";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export async function getAdminOverview() {
  const since = new Date(Date.now() - WEEK_MS);

  const [
    tenants,
    userCount,
    courseCount,
    assessmentCount,
    attemptCount,
    pendingGrading,
    newUsers,
    newTenants,
    errorCount,
    warnCount,
    openTickets,
    pendingPayments,
    recentLogs,
    planCatalog,
  ] = await Promise.all([
    db.tenant.findMany({
      include: {
        subscription: true,
        memberships: {
          where: { role: "OWNER", status: "ACTIVE" },
          take: 1,
          include: { user: { select: { name: true, email: true } } },
        },
        _count: { select: { memberships: true, courses: true, assessments: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.user.count(),
    db.course.count(),
    db.assessment.count(),
    db.attempt.count(),
    db.attempt.count({ where: { status: "SUBMITTED" } }),
    db.user.count({ where: { createdAt: { gte: since } } }),
    db.tenant.count({ where: { createdAt: { gte: since } } }),
    db.systemLog.count({ where: { level: "ERROR" } }),
    db.systemLog.count({ where: { level: "WARN" } }),
    db.supportTicket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS", "WAITING"] } } }),
    db.payment.count({ where: { status: "PENDING" } }),
    db.systemLog.findMany({ orderBy: { createdAt: "desc" }, take: 6 }),
    getPlanCatalog(),
  ]);

  const planValues = Object.values(planCatalog);
  const fallbackPlan = planCatalog.STARTER ?? planValues[0] ?? PLANS.STARTER;

  const mrrByCurrency = tenants.reduce<Partial<Record<Currency, number>>>((sums, tenant) => {
    const subscription = tenant.subscription;
    if (!subscription || subscription.status !== "ACTIVE" || tenant.suspended) return sums;
    const currency = currencyFor(tenant.currency);
    const plan = planCatalog[subscription.plan] ?? fallbackPlan;
    const interval = isBillingInterval(subscription.billingInterval)
      ? subscription.billingInterval
      : "MONTHLY";
    const periodPrice = subscription.effectivePrice ?? priceFor(plan, currency);
    // Normalize quarterly / annual subscriptions to a monthly-equivalent MRR.
    sums[currency] = (sums[currency] ?? 0) + periodPrice / BILLING_INTERVAL_MONTHS[interval];
    return sums;
  }, {});

  const mrr = (Object.entries(mrrByCurrency) as [Currency, number][])
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, amount]) => ({
      currency,
      label: CURRENCY_LABELS[currency],
      amount,
      display: formatMoney(amount, currency, { decimals: 0 }),
    }));

  const planIds = Object.keys(planCatalog);
  const planDistribution = planIds.map((id) => ({
    id,
    name: planCatalog[id].name,
    count: tenants.filter((tenant) => tenant.subscription?.plan === id).length,
  }));

  const workspaceSummaries = tenants.map((tenant) => ({
    id: tenant.id,
    name: tenant.name,
    slug: tenant.slug,
    kind: tenant.kind,
    brandColor: tenant.brandColor,
    logoUrl: tenant.logoUrl,
    logoUpdatedAt: tenant.logoUpdatedAt,
    suspended: tenant.suspended,
    status: tenant.subscription?.status ?? "NONE",
    plan: tenant.subscription?.plan ?? "STARTER",
    trialDaysLeft: tenant.trialEndsAt
      ? Math.max(0, Math.ceil((tenant.trialEndsAt.getTime() - Date.now()) / 86_400_000))
      : 0,
    owner: tenant.memberships[0]?.user ?? null,
    memberCount: tenant._count.memberships,
    courseCount: tenant._count.courses,
    assessmentCount: tenant._count.assessments,
  }));

  const tenantNames = new Map(tenants.map((tenant) => [tenant.id, tenant.name]));

  return {
    metrics: {
      workspaceCount: tenants.length,
      activeCount: tenants.filter((t) => !t.suspended && t.subscription?.status === "ACTIVE").length,
      trialingCount: tenants.filter(
        (t) => !t.suspended && (t.subscription?.status === "TRIALING" || Boolean(t.trialEndsAt))
      ).length,
      suspendedCount: tenants.filter((t) => t.suspended).length,
      pastDueCount: tenants.filter((t) => t.subscription?.status === "PAST_DUE").length,
      userCount,
      newUsers,
      newTenants,
      courseCount,
      assessmentCount,
      attemptCount,
      pendingGrading,
      errorCount,
      warnCount,
      openTickets,
      pendingPayments,
    },
    mrr,
    mrrLabel: mrr.map((entry) => entry.display).join(" · ") || formatMoney(0, DEFAULT_CURRENCY, { decimals: 0 }),
    planDistribution,
    workspaceSummaries,
    recentLogs: recentLogs.map((entry) => ({
      id: entry.id,
      level: entry.level,
      source: entry.source,
      message: entry.message,
      detail: entry.detail,
      createdAt: entry.createdAt,
      workspace: entry.tenantId ? tenantNames.get(entry.tenantId) ?? null : null,
    })),
  };
}
