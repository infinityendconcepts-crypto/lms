import Link from "next/link";
import { redirect } from "next/navigation";
import {
  CalendarClock,
  CheckCircle2,
  CreditCard,
  ReceiptText,
  RefreshCw,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { db } from "@/lib/db";
import { ActionNotice } from "@/components/admin/ActionNotice";
import { InvoiceManager } from "@/components/admin/InvoiceManager";
import { QuoteManager } from "@/components/admin/QuoteManager";
import { SubmitButton } from "@/components/SubmitButton";
import { Badge, PageHeader, Stat, StatusBadge, Tabs } from "@/components/ui";
import {
  renewFinanceSubscriptionAction,
  updateFinanceSubscriptionAction,
} from "@/lib/actions/finance";
import {
  hasPlatformPermission,
  requirePlatformAdmin,
} from "@/lib/platform-access";
import { getPlanCatalog } from "@/lib/plan-catalog";
import {
  BILLING_INTERVALS,
  BILLING_INTERVAL_LABELS,
  BILLING_INTERVAL_MONTHS,
  DEFAULT_CURRENCY,
  PAYMENT_GATEWAYS,
  PAYMENT_GATEWAY_LABELS,
  PLANS,
  currencyFor,
  isBillingInterval,
  priceForInterval,
  type Currency,
} from "@/lib/plans";
import { cn, formatDate, formatMoney } from "@/lib/utils";

export const metadata = { title: "Finance · Platform admin" };
export const dynamic = "force-dynamic";

type Tab = "overview" | "subscriptions" | "payments" | "invoices" | "quotes";
const TABS: Tab[] = ["overview", "subscriptions", "payments", "invoices", "quotes"];
const PAYMENT_STATUSES = ["PENDING", "CONFIRMED", "REJECTED"] as const;
type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

function tabHref(tab: Tab, extra: Record<string, string> = {}) {
  const params = new URLSearchParams({ tab, ...extra });
  return `/admin/finance?${params.toString()}`;
}

function summarize(amounts: Partial<Record<Currency, number>>) {
  const parts = (Object.entries(amounts) as [Currency, number][])
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, amount]) => formatMoney(amount, currency, { decimals: 0 }));
  return parts.join(" · ") || formatMoney(0, DEFAULT_CURRENCY, { decimals: 0 });
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; tab?: string; status?: string }>;
}) {
  const sp = await searchParams;
  const { access } = await requirePlatformAdmin();
  const canFinance = hasPlatformPermission(access.permissions, "platform.finance.manage");
  const canManageInvoices =
    canFinance || hasPlatformPermission(access.permissions, "platform.invoices.manage");
  if (!canFinance && !canManageInvoices) {
    redirect(`/admin/dashboard?denied=${encodeURIComponent("platform.finance.manage")}`);
  }

  const requestedTab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : null;
  const tab: Tab = canFinance ? (requestedTab ?? "overview") : "invoices";
  const paymentStatus = PAYMENT_STATUSES.includes(sp.status as PaymentStatus)
    ? (sp.status as PaymentStatus)
    : null;

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const renewalWindow = new Date(now.getTime() + 30 * 86_400_000);

  const [planCatalog, subscriptions, payments, invoices, quotes, tenants, collectedPayments] =
    await Promise.all([
      getPlanCatalog(),
      db.subscription.findMany({
        include: {
          tenant: {
            select: { id: true, name: true, slug: true, currency: true, suspended: true },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.payment.findMany({
        where: paymentStatus ? { status: paymentStatus } : {},
        include: {
          tenant: { select: { name: true, slug: true } },
          subscription: { select: { plan: true, billingInterval: true } },
          reviewedBy: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      db.invoice.findMany({
        include: { tenant: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      db.quote.findMany({
        include: { tenant: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      db.tenant.findMany({
        orderBy: { name: "asc" },
        select: { id: true, name: true },
        take: 300,
      }),
      db.payment.findMany({
        where: { status: "CONFIRMED", paidAt: { gte: monthStart } },
        select: { amount: true, currency: true },
        take: 1_000,
      }),
    ]);

  const fallbackPlan =
    planCatalog.STARTER ?? Object.values(planCatalog)[0] ?? PLANS.STARTER;
  const activeSubscriptions = subscriptions.filter(
    (subscription) => subscription.status === "ACTIVE" && !subscription.tenant.suspended
  );
  const pastDue = subscriptions.filter((subscription) => subscription.status === "PAST_DUE");
  const pendingPaymentCount = await db.payment.count({ where: { status: "PENDING" } });

  const mrrByCurrency: Partial<Record<Currency, number>> = {};
  for (const subscription of activeSubscriptions) {
    const currency = currencyFor(subscription.tenant.currency);
    const plan = planCatalog[subscription.plan] ?? fallbackPlan;
    const interval = isBillingInterval(subscription.billingInterval)
      ? subscription.billingInterval
      : "MONTHLY";
    const periodPrice = subscription.effectivePrice ?? priceForInterval(plan, currency, interval);
    mrrByCurrency[currency] =
      (mrrByCurrency[currency] ?? 0) + periodPrice / BILLING_INTERVAL_MONTHS[interval];
  }

  const collectedByCurrency: Partial<Record<Currency, number>> = {};
  for (const payment of collectedPayments) {
    const currency = currencyFor(payment.currency);
    collectedByCurrency[currency] = (collectedByCurrency[currency] ?? 0) + payment.amount;
  }

  const unpaidInvoices = invoices.filter((invoice) => invoice.status === "UNPAID");
  const outstandingByCurrency: Partial<Record<Currency, number>> = {};
  for (const invoice of unpaidInvoices) {
    const currency = currencyFor(invoice.currency);
    outstandingByCurrency[currency] = (outstandingByCurrency[currency] ?? 0) + invoice.amount;
  }

  const upcomingRenewals = subscriptions
    .filter(
      (subscription) =>
        subscription.currentPeriodEnd &&
        subscription.currentPeriodEnd >= now &&
        subscription.currentPeriodEnd <= renewalWindow &&
        (subscription.status === "ACTIVE" || subscription.status === "TRIALING")
    )
    .sort(
      (a, b) =>
        (a.currentPeriodEnd?.getTime() ?? 0) - (b.currentPeriodEnd?.getTime() ?? 0)
    )
    .slice(0, 8);

  const statusCounts = subscriptions.reduce<Record<string, number>>((counts, subscription) => {
    counts[subscription.status] = (counts[subscription.status] ?? 0) + 1;
    return counts;
  }, {});

  const tabs: { href: string; label: string; count?: number }[] = [];
  if (canFinance) {
    tabs.push(
      { href: tabHref("overview"), label: "Overview" },
      {
        href: tabHref("subscriptions"),
        label: "Subscriptions",
        count: subscriptions.length,
      },
      {
        href: tabHref("payments"),
        label: "Payment history",
        count: pendingPaymentCount,
      }
    );
  }
  if (canManageInvoices) {
    tabs.push({ href: tabHref("invoices"), label: "Invoices", count: unpaidInvoices.length });
    tabs.push({
      href: tabHref("quotes"),
      label: "Quotes",
      count: quotes.filter((q) => ["DRAFT", "SENT"].includes(q.status)).length,
    });
  }

  const statusFilters: { value: PaymentStatus | null; label: string }[] = [
    { value: null, label: "All" },
    { value: "PENDING", label: "Pending" },
    { value: "CONFIRMED", label: "Confirmed" },
    { value: "REJECTED", label: "Rejected" },
  ];

  return (
    <div>
      <ActionNotice saved={sp.saved} error={sp.error} />

      <PageHeader
        eyebrow="Platform admin"
        title="Finance"
        subtitle="Track recurring subscriptions, confirm payment history and manage the platform invoice ledger."
        actions={<Badge tone="brand">{activeSubscriptions.length} active</Badge>}
      />

      <div className="mt-6">
        <Tabs items={tabs} current={tabHref(tab, paymentStatus ? { status: paymentStatus } : {})} />
      </div>

      {tab === "overview" && (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat
              label="Monthly recurring revenue"
              value={summarize(mrrByCurrency)}
              hint="Active subscriptions, normalized monthly"
              icon={<TrendingUp className="size-4" />}
            />
            <Stat
              label="Collected this month"
              value={summarize(collectedByCurrency)}
              hint={`${collectedPayments.length} confirmed payment${collectedPayments.length === 1 ? "" : "s"}`}
              icon={<Wallet className="size-4" />}
            />
            <Stat
              label="Outstanding invoices"
              value={summarize(outstandingByCurrency)}
              hint={`${unpaidInvoices.length} unpaid invoice${unpaidInvoices.length === 1 ? "" : "s"}`}
              icon={<ReceiptText className="size-4" />}
            />
            <Stat
              label="Payment requests"
              value={pendingPaymentCount}
              hint={pastDue.length ? `${pastDue.length} subscription${pastDue.length === 1 ? "" : "s"} past due` : "Nothing past due"}
              icon={<CreditCard className="size-4" />}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-[1.15fr_1fr]">
            <section className="card overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
                <h3 className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <CalendarClock className="size-4 text-brand-500" /> Upcoming renewals
                </h3>
                <Link
                  href={tabHref("subscriptions")}
                  className="text-[11px] font-semibold text-brand-600 hover:underline"
                >
                  All subscriptions →
                </Link>
              </div>
              {upcomingRenewals.length === 0 ? (
                <p className="px-5 py-8 text-center text-xs text-slate-400">
                  No renewals due in the next 30 days.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {upcomingRenewals.map((subscription) => {
                    const currency = currencyFor(subscription.tenant.currency);
                    const plan = planCatalog[subscription.plan] ?? fallbackPlan;
                    const interval = isBillingInterval(subscription.billingInterval)
                      ? subscription.billingInterval
                      : "MONTHLY";
                    const price =
                      subscription.effectivePrice ??
                      priceForInterval(plan, currency, interval);
                    return (
                      <div
                        key={subscription.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-5 py-3"
                      >
                        <div>
                          <p className="text-xs font-semibold text-slate-800">
                            {subscription.tenant.name}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {plan.name} · {BILLING_INTERVAL_LABELS[interval]}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs font-bold text-slate-800">
                            {formatMoney(price, currency)}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {formatDate(subscription.currentPeriodEnd)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="card overflow-hidden">
              <div className="border-b border-slate-100 px-5 py-3.5">
                <h3 className="text-xs font-bold text-slate-800">Billing health</h3>
              </div>
              <div className="grid grid-cols-2 gap-px bg-slate-100">
                {[
                  ["ACTIVE", "Active"],
                  ["TRIALING", "Trialing"],
                  ["PENDING_PAYMENT", "Pending payment"],
                  ["PAST_DUE", "Past due"],
                  ["CANCELED", "Canceled"],
                  ["", "No subscription"],
                ].map(([status, label]) => {
                  const count =
                    status === ""
                      ? Math.max(0, tenants.length - subscriptions.length)
                      : (statusCounts[status] ?? 0);
                  return (
                    <div key={label} className="bg-white px-5 py-3.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {label}
                      </p>
                      <p className="mt-1 text-lg font-bold text-slate-900">{count}</p>
                    </div>
                  );
                })}
              </div>
              <div className="border-t border-slate-100 px-5 py-3">
                <Link
                  href={tabHref("payments")}
                  className="text-[11px] font-semibold text-brand-600 hover:underline"
                >
                  Review payment history →
                </Link>
              </div>
            </section>
          </div>

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
              <h3 className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <CheckCircle2 className="size-4 text-brand-500" /> Recent payments
              </h3>
              <Link
                href={tabHref("payments")}
                className="text-[11px] font-semibold text-brand-600 hover:underline"
              >
                Full history →
              </Link>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Workspace</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Recorded</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-xs text-slate-400">
                        No payments recorded yet.
                      </td>
                    </tr>
                  ) : (
                    payments.slice(0, 6).map((payment) => (
                      <tr key={payment.id}>
                        <td className="font-mono text-[11px] font-semibold text-slate-800">
                          {payment.invoiceNumber}
                        </td>
                        <td className="text-[11px] text-slate-600">{payment.tenant.name}</td>
                        <td className="text-[11px] text-slate-600">
                          {formatMoney(payment.amount, payment.currency)}
                        </td>
                        <td>
                          <StatusBadge
                            status={
                              payment.status === "CONFIRMED"
                                ? "PAYMENT_CONFIRMED"
                                : payment.status === "REJECTED"
                                  ? "PAYMENT_REJECTED"
                                  : payment.status
                            }
                          />
                        </td>
                        <td className="text-[11px] text-slate-500">
                          {formatDate(payment.createdAt, true)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {tab === "subscriptions" && (
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
            <h3 className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <RefreshCw className="size-4 text-brand-500" /> Workspace subscriptions
            </h3>
            <Badge tone={pastDue.length ? "red" : "green"}>
              {pastDue.length ? `${pastDue.length} past due` : "All current"}
            </Badge>
          </div>
          {subscriptions.length === 0 ? (
            <p className="px-5 py-10 text-center text-xs text-slate-400">
              No workspace subscriptions yet.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Workspace</th>
                    <th>Plan</th>
                    <th>Status</th>
                    <th>Interval</th>
                    <th>Period price</th>
                    <th>Renews</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {subscriptions.map((subscription) => {
                    const currency = currencyFor(subscription.tenant.currency);
                    const plan = planCatalog[subscription.plan] ?? fallbackPlan;
                    const interval = isBillingInterval(subscription.billingInterval)
                      ? subscription.billingInterval
                      : "MONTHLY";
                    const price =
                      subscription.effectivePrice ??
                      priceForInterval(plan, currency, interval);
                    return (
                      <tr key={subscription.id}>
                        <td>
                          <p className="text-[11px] font-semibold text-slate-800">
                            {subscription.tenant.name}
                          </p>
                          <p className="text-[10px] text-slate-400">{subscription.tenant.slug}</p>
                          {subscription.cancelAtPeriodEnd && (
                            <p className="mt-0.5 text-[10px] font-medium text-amber-600">
                              Cancels at period end
                            </p>
                          )}
                        </td>
                        <td className="text-[11px] text-slate-600">{plan.name}</td>
                        <td>
                          <StatusBadge status={subscription.status} />
                        </td>
                        <td className="text-[11px] text-slate-600">
                          {BILLING_INTERVAL_LABELS[interval]}
                        </td>
                        <td className="text-[11px] text-slate-700">
                          {formatMoney(price, currency)}
                        </td>
                        <td className="text-[11px] text-slate-500">
                          {formatDate(subscription.currentPeriodEnd)}
                        </td>
                        <td>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <form action={renewFinanceSubscriptionAction}>
                              <input type="hidden" name="tenantId" value={subscription.tenant.id} />
                              <input type="hidden" name="billingInterval" value={interval} />
                              <SubmitButton
                                variant="secondary"
                                className="btn-sm"
                                pendingText="Renewing…"
                              >
                                Renew
                              </SubmitButton>
                            </form>
                            <details className="relative">
                              <summary className="btn-ghost btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                                Edit
                              </summary>
                              <form
                                action={updateFinanceSubscriptionAction}
                                className="absolute right-0 z-20 mt-2 w-80 space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
                              >
                                <input type="hidden" name="tenantId" value={subscription.tenant.id} />
                                <div>
                                  <label
                                    className="label"
                                    htmlFor={`finance-plan-${subscription.id}`}
                                  >
                                    Plan
                                  </label>
                                  <select
                                    id={`finance-plan-${subscription.id}`}
                                    name="plan"
                                    className="select"
                                    defaultValue={subscription.plan}
                                  >
                                    {Object.values(planCatalog)
                                      .sort((a, b) => a.sortOrder - b.sortOrder)
                                      .map((option) => (
                                        <option key={option.id} value={option.id}>
                                          {option.name}
                                          {option.isActive ? "" : " (hidden)"}
                                        </option>
                                      ))}
                                  </select>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label
                                      className="label"
                                      htmlFor={`finance-status-${subscription.id}`}
                                    >
                                      Status
                                    </label>
                                    <select
                                      id={`finance-status-${subscription.id}`}
                                      name="status"
                                      className="select"
                                      defaultValue={subscription.status}
                                    >
                                      <option value="TRIALING">Trialing</option>
                                      <option value="ACTIVE">Active</option>
                                      <option value="PENDING_PAYMENT">Pending payment</option>
                                      <option value="PAST_DUE">Past due</option>
                                      <option value="CANCELED">Canceled</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label
                                      className="label"
                                      htmlFor={`finance-interval-${subscription.id}`}
                                    >
                                      Interval
                                    </label>
                                    <select
                                      id={`finance-interval-${subscription.id}`}
                                      name="billingInterval"
                                      className="select"
                                      defaultValue={interval}
                                    >
                                      {BILLING_INTERVALS.map((option) => (
                                        <option key={option} value={option}>
                                          {BILLING_INTERVAL_LABELS[option]}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label
                                      className="label"
                                      htmlFor={`finance-seats-${subscription.id}`}
                                    >
                                      Seats
                                    </label>
                                    <input
                                      id={`finance-seats-${subscription.id}`}
                                      name="seats"
                                      type="number"
                                      min={1}
                                      max={1_000_000}
                                      className="input"
                                      defaultValue={subscription.seats}
                                    />
                                  </div>
                                  <div>
                                    <label
                                      className="label"
                                      htmlFor={`finance-renews-${subscription.id}`}
                                    >
                                      Renews on
                                    </label>
                                    <input
                                      id={`finance-renews-${subscription.id}`}
                                      name="renewsOn"
                                      type="date"
                                      className="input"
                                      defaultValue={
                                        subscription.currentPeriodEnd
                                          ? subscription.currentPeriodEnd.toISOString().slice(0, 10)
                                          : ""
                                      }
                                    />
                                  </div>
                                </div>
                                <div>
                                  <label
                                    className="label"
                                    htmlFor={`finance-gateway-${subscription.id}`}
                                  >
                                    Payment gateway
                                  </label>
                                  <select
                                    id={`finance-gateway-${subscription.id}`}
                                    name="paymentGateway"
                                    className="select"
                                    defaultValue={subscription.paymentGateway ?? ""}
                                  >
                                    <option value="">Not set</option>
                                    {PAYMENT_GATEWAYS.map((gateway) => (
                                      <option key={gateway} value={gateway}>
                                        {PAYMENT_GATEWAY_LABELS[gateway]}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <label className="flex items-center gap-2 text-[11px] text-slate-600">
                                  <input
                                    type="checkbox"
                                    name="cancelAtPeriodEnd"
                                    defaultChecked={subscription.cancelAtPeriodEnd}
                                    className="size-3.5"
                                  />
                                  Cancel at period end
                                </label>
                                <SubmitButton className="w-full" pendingText="Saving…">
                                  Save subscription
                                </SubmitButton>
                              </form>
                            </details>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "payments" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {statusFilters.map((filter) => {
              const href = filter.value
                ? tabHref("payments", { status: filter.value })
                : tabHref("payments");
              const active = paymentStatus === filter.value;
              return (
                <Link
                  key={filter.label}
                  href={href}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition",
                    active
                      ? "border-brand-200 bg-brand-50 text-brand-700"
                      : "border-slate-200 bg-white text-slate-500 hover:border-slate-300"
                  )}
                >
                  {filter.label}
                </Link>
              );
            })}
          </div>

          <Link
            href="/admin/billing?tab=requests"
            className="inline-block text-[11px] font-semibold text-brand-600 hover:underline"
          >
            Confirm pending payment requests in Payments & billing →
          </Link>

          {pastDue.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
              {pastDue.length} subscription{pastDue.length === 1 ? "" : "s"} past due:{" "}
              {pastDue.map((subscription) => subscription.tenant.name).join(", ")}.
            </div>
          )}

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
              <h3 className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <CreditCard className="size-4 text-brand-500" /> Payment history
              </h3>
              <Badge tone="slate">{payments.length} records</Badge>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Workspace</th>
                    <th>Plan</th>
                    <th>Gateway</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Paid</th>
                    <th>Reviewed by</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-xs text-slate-400">
                        No payments match this filter.
                      </td>
                    </tr>
                  ) : (
                    payments.map((payment) => (
                      <tr key={payment.id}>
                        <td>
                          <p className="font-mono text-[11px] font-semibold text-slate-800">
                            {payment.invoiceNumber}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {formatDate(payment.createdAt, true)}
                          </p>
                        </td>
                        <td className="text-[11px] text-slate-600">{payment.tenant.name}</td>
                        <td className="text-[11px] text-slate-600">
                          {planCatalog[payment.plan]?.name ?? payment.plan}
                        </td>
                        <td className="text-[11px] text-slate-600">
                          {PAYMENT_GATEWAY_LABELS[
                            payment.gateway as keyof typeof PAYMENT_GATEWAY_LABELS
                          ] ?? payment.gateway}
                        </td>
                        <td className="text-[11px] text-slate-700">
                          {formatMoney(payment.amount, payment.currency)}
                        </td>
                        <td>
                          <StatusBadge
                            status={
                              payment.status === "CONFIRMED"
                                ? "PAYMENT_CONFIRMED"
                                : payment.status === "REJECTED"
                                  ? "PAYMENT_REJECTED"
                                  : payment.status
                            }
                          />
                        </td>
                        <td className="text-[11px] text-slate-500">
                          {formatDate(payment.paidAt)}
                        </td>
                        <td className="text-[11px] text-slate-500">
                          {payment.reviewedBy?.name ?? "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {tab === "invoices" && (
        <InvoiceManager
          invoices={invoices}
          tenants={tenants}
          canManage={canManageInvoices}
        />
      )}

      {tab === "quotes" && (
        <QuoteManager
          quotes={quotes}
          tenants={tenants}
          canManage={canManageInvoices}
        />
      )}
    </div>
  );
}
