import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Building2,
  CircleDollarSign,
  FileText,
  Megaphone,
  ReceiptText,
  TrendingUp,
  Users,
} from "lucide-react";
import { db } from "@/lib/db";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { getPlanCatalog } from "@/lib/plan-catalog";
import {
  BILLING_INTERVAL_MONTHS,
  DEFAULT_CURRENCY,
  currencyFor,
  isBillingInterval,
  PLANS,
  priceForInterval,
  type Currency,
} from "@/lib/plans";
import { formatMoney } from "@/lib/utils";
import { Badge, PageHeader, Stat } from "@/components/ui";
import { ChartCard, DonutChart, HorizontalBarChart } from "@/components/charts";

export const metadata = { title: "Reports · Platform admin" };
export const dynamic = "force-dynamic";

const TONES = [
  "text-brand-500",
  "text-emerald-500",
  "text-sky-500",
  "text-amber-500",
  "text-rose-500",
  "text-violet-500",
  "text-slate-500",
];

function sumByCurrency(rows: { amount: number; currency: string }[]) {
  const sums: Partial<Record<Currency, number>> = {};
  for (const row of rows) {
    const currency = currencyFor(row.currency);
    sums[currency] = (sums[currency] ?? 0) + row.amount;
  }
  return sums;
}

function summarize(amounts: Partial<Record<Currency, number>>) {
  const parts = (Object.entries(amounts) as [Currency, number][])
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, amount]) => formatMoney(amount, currency, { decimals: 0 }));
  return parts.join(" · ") || formatMoney(0, DEFAULT_CURRENCY, { decimals: 0 });
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  const date = new Date(y, (m ?? 1) - 1, 1);
  return date.toLocaleString("en", { month: "short" });
}

export default async function Page() {
  await requirePlatformAdmin("platform.reports.view");

  const now = new Date();
  const since6 = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const since30 = new Date(now.getTime() - 30 * 86_400_000);

  const [
    planCatalog,
    tenants,
    subscriptions,
    payments,
    invoices,
    quotes,
    campaigns,
    contacts,
    users,
  ] = await Promise.all([
    getPlanCatalog(),
    db.tenant.findMany({ select: { id: true, currency: true, suspended: true, createdAt: true } }),
    db.subscription.findMany({
      include: { tenant: { select: { currency: true, suspended: true } } },
      orderBy: { createdAt: "desc" },
    }),
    db.payment.findMany({
      select: { amount: true, currency: true, status: true, createdAt: true, paidAt: true },
      orderBy: { createdAt: "desc" },
      take: 2000,
    }),
    db.invoice.findMany({
      select: { amount: true, currency: true, status: true, createdAt: true, paidAt: true },
      orderBy: { createdAt: "desc" },
      take: 2000,
    }),
    db.quote.findMany({
      select: { amount: true, currency: true, status: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 2000,
    }),
    db.crmCampaign.findMany({
      select: {
        id: true,
        name: true,
        status: true,
        channel: true,
        sentCount: true,
        failedCount: true,
        createdAt: true,
        _count: { select: { recipients: true } },
        recipients: { select: { openCount: true, clickCount: true, status: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    db.crmContact.findMany({
      select: { stage: true, source: true, consentEmail: true, consentSms: true, consentWhatsapp: true, unsubscribedAt: true, createdAt: true },
      take: 5000,
    }),
    db.user.count(),
  ]);

  const fallbackPlan = planCatalog.STARTER ?? Object.values(planCatalog)[0] ?? PLANS.STARTER;
  const activeSubscriptions = subscriptions.filter((s) => s.status === "ACTIVE" && !s.tenant.suspended);

  const mrrByCurrency: Partial<Record<Currency, number>> = {};
  for (const s of activeSubscriptions) {
    const currency = currencyFor(s.tenant.currency);
    const plan = planCatalog[s.plan] ?? fallbackPlan;
    const interval = isBillingInterval(s.billingInterval) ? s.billingInterval : "MONTHLY";
    const periodPrice = s.effectivePrice ?? priceForInterval(plan, currency, interval);
    mrrByCurrency[currency] = (mrrByCurrency[currency] ?? 0) + periodPrice / BILLING_INTERVAL_MONTHS[interval];
  }

  const confirmedPayments = payments.filter((p) => p.status === "CONFIRMED");
  const collected30 = confirmedPayments.filter((p) => (p.paidAt ?? p.createdAt) >= since30);
  const collectedByCurrency = sumByCurrency(collected30);
  const outstandingInvoices = invoices.filter((i) => i.status === "UNPAID");
  const outstandingByCurrency = sumByCurrency(outstandingInvoices);
  const openQuotes = quotes.filter((q) => ["DRAFT", "SENT"].includes(q.status));
  const quotePipelineByCurrency = sumByCurrency(openQuotes);

  const subStatusSegments = [
    { label: "Active", value: subscriptions.filter((s) => s.status === "ACTIVE").length, color: TONES[1] },
    { label: "Trialing", value: subscriptions.filter((s) => s.status === "TRIALING").length, color: TONES[2] },
    { label: "Pending payment", value: subscriptions.filter((s) => s.status === "PENDING_PAYMENT").length, color: TONES[3] },
    { label: "Past due", value: subscriptions.filter((s) => s.status === "PAST_DUE").length, color: TONES[4] },
    { label: "Canceled", value: subscriptions.filter((s) => s.status === "CANCELED").length, color: TONES[6] },
  ].filter((s) => s.value > 0);

  const invoiceSegments = [
    { label: "Paid", value: invoices.filter((i) => i.status === "PAID").length, color: TONES[1] },
    { label: "Unpaid", value: invoices.filter((i) => i.status === "UNPAID").length, color: TONES[3] },
    { label: "Void", value: invoices.filter((i) => i.status === "VOID").length, color: TONES[6] },
  ].filter((s) => s.value > 0);

  const quoteSegments = [
    { label: "Draft", value: quotes.filter((q) => q.status === "DRAFT").length, color: TONES[6] },
    { label: "Sent", value: quotes.filter((q) => q.status === "SENT").length, color: TONES[2] },
    { label: "Accepted", value: quotes.filter((q) => q.status === "ACCEPTED").length, color: TONES[1] },
    { label: "Declined", value: quotes.filter((q) => q.status === "DECLINED").length, color: TONES[4] },
    { label: "Expired", value: quotes.filter((q) => q.status === "EXPIRED").length, color: TONES[3] },
    { label: "Void", value: quotes.filter((q) => q.status === "VOID").length, color: TONES[5] },
  ].filter((s) => s.value > 0);

  const contactStageSegments = [
    { label: "Lead", value: contacts.filter((c) => c.stage === "LEAD").length, color: TONES[2] },
    { label: "Qualified", value: contacts.filter((c) => c.stage === "QUALIFIED").length, color: TONES[0] },
    { label: "Customer", value: contacts.filter((c) => c.stage === "CUSTOMER").length, color: TONES[1] },
    { label: "Partner", value: contacts.filter((c) => c.stage === "PARTNER").length, color: TONES[5] },
    { label: "Churned", value: contacts.filter((c) => c.stage === "CHURNED").length, color: TONES[6] },
  ].filter((s) => s.value > 0);

  const planData = Object.values(planCatalog)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((plan, i) => ({
      label: plan.name,
      value: subscriptions.filter((s) => s.plan === plan.id).length,
      color: ["bg-brand-500", "bg-emerald-500", "bg-sky-500", "bg-amber-500", "bg-violet-500"][i % 5],
    }))
    .filter((d) => d.value > 0);

  const months: string[] = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(monthKey(d));
  }

  const revenueByMonth = months.map((key) => {
    const rows = confirmedPayments.filter((p) => monthKey(p.paidAt ?? p.createdAt) === key);
    const total = rows.reduce((sum, p) => sum + p.amount, 0);
    return { label: monthLabel(key), value: total };
  });
  const revenueMax = Math.max(1, ...revenueByMonth.map((r) => r.value));

  const campaignRows = campaigns.slice(0, 8).map((c) => {
    const opens = c.recipients.reduce((sum, r) => sum + r.openCount, 0);
    const clicks = c.recipients.reduce((sum, r) => sum + r.clickCount, 0);
    const sent = c.recipients.filter((r) => r.status === "SENT").length || c.sentCount;
    return {
      label: c.name.length > 28 ? `${c.name.slice(0, 28)}…` : c.name,
      value: sent ? Math.round((opens / sent) * 100) : 0,
      secondary: sent ? Math.round((clicks / sent) * 100) : 0,
    };
  });

  const recentTenants = tenants.filter((t) => t.createdAt >= since6).length;
  const consented = {
    email: contacts.filter((c) => c.consentEmail && !c.unsubscribedAt).length,
    sms: contacts.filter((c) => c.consentSms && !c.unsubscribedAt).length,
    whatsapp: contacts.filter((c) => c.consentWhatsapp && !c.unsubscribedAt).length,
  };

  return (
    <div>
      <PageHeader
        eyebrow="Platform admin"
        title="Reports"
        subtitle="Charts and analytics across finance, subscriptions, quotes, CRM and platform growth."
        actions={<Badge tone="brand">Last 6 months</Badge>}
      />

      <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="MRR" value={summarize(mrrByCurrency)} hint={`${activeSubscriptions.length} active subscriptions`} icon={<TrendingUp className="size-4" />} />
        <Stat label="Collected (30 days)" value={summarize(collectedByCurrency)} hint={`${collected30.length} confirmed payments`} icon={<CircleDollarSign className="size-4" />} />
        <Stat label="Outstanding invoices" value={summarize(outstandingByCurrency)} hint={`${outstandingInvoices.length} unpaid`} icon={<ReceiptText className="size-4" />} />
        <Stat label="Open quote pipeline" value={summarize(quotePipelineByCurrency)} hint={`${openQuotes.length} draft/sent quotes`} icon={<FileText className="size-4" />} />
      </div>

      <div className="mt-5 grid gap-4 xl:grid-cols-2">
        <ChartCard title="Revenue collected by month" subtitle="Confirmed payment amounts by paid/created month.">
          {revenueByMonth.every((r) => r.value === 0) ? (
            <p className="text-sm text-slate-400">No confirmed payments in the last 6 months.</p>
          ) : (
            <div className="space-y-2">
              {revenueByMonth.map((row) => (
                <div key={row.label} className="grid items-center gap-2 sm:grid-cols-[3rem_minmax(0,1fr)_auto]">
                  <span className="text-[11px] font-medium text-slate-500">{row.label}</span>
                  <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-brand-500" style={{ width: `${(row.value / revenueMax) * 100}%` }} />
                  </div>
                  <span className="text-right text-[10px] font-semibold tabular-nums text-slate-600">{Math.round(row.value).toLocaleString()}</span>
                </div>
              ))}
              <p className="text-[10px] text-slate-400">Amounts shown in payment currency units (mixed currencies summed numerically).</p>
            </div>
          )}
        </ChartCard>

        <ChartCard title="Subscription status" subtitle="Current workspace subscription health.">
          <DonutChart
            segments={subStatusSegments}
            centerValue={String(subscriptions.length)}
            centerLabel="Total"
            empty="No subscriptions yet."
          />
        </ChartCard>

        <ChartCard title="Invoice status" subtitle="Issued platform invoices.">
          <DonutChart
            segments={invoiceSegments}
            centerValue={String(invoices.length)}
            centerLabel="Invoices"
            empty="No invoices yet."
          />
        </ChartCard>

        <ChartCard title="Quote status" subtitle="Sales quote pipeline.">
          <DonutChart
            segments={quoteSegments}
            centerValue={String(quotes.length)}
            centerLabel="Quotes"
            empty="No quotes yet."
          />
        </ChartCard>

        <ChartCard title="CRM contact stages" subtitle="Current marketing/sales pipeline.">
          <DonutChart
            segments={contactStageSegments}
            centerValue={String(contacts.length)}
            centerLabel="Contacts"
            empty="No CRM contacts yet."
          />
        </ChartCard>

        <ChartCard title="Plan distribution" subtitle="Subscriptions by plan.">
          <HorizontalBarChart
            data={planData}
            max={Math.max(1, ...planData.map((d) => d.value))}
            valueSuffix=""
            empty="No plan subscriptions yet."
          />
        </ChartCard>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <ChartCard
          title="Campaign performance"
          subtitle="Open rate (dark) and click rate (green) for recent campaigns."
          action={<Link href="/admin/crm" className="text-[11px] font-semibold text-brand-600 hover:underline">Open CRM →</Link>}
        >
          <HorizontalBarChart
            data={campaignRows}
            max={100}
            valueSuffix="%"
            empty="No campaign delivery data yet."
          />
        </ChartCard>

        <ChartCard title="Platform snapshot" subtitle="High-level totals.">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400"><Building2 className="size-3.5" /> Workspaces</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{tenants.length}</p>
              <p className="text-[10px] text-slate-400">{recentTenants} new in 6 months</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400"><Users className="size-3.5" /> Users</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{users}</p>
              <p className="text-[10px] text-slate-400">Platform accounts</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400"><Megaphone className="size-3.5" /> Campaigns</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{campaigns.length}</p>
              <p className="text-[10px] text-slate-400">Total campaigns</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400"><BarChart3 className="size-3.5" /> Opted-in contacts</p>
              <p className="mt-1 text-sm font-bold text-slate-900">{consented.email} email</p>
              <p className="text-[10px] text-slate-400">{consented.sms} SMS · {consented.whatsapp} WhatsApp</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/admin/finance" className="btn-secondary btn-sm">Finance <ArrowRight className="size-3.5" /></Link>
            <Link href="/admin/crm" className="btn-secondary btn-sm">CRM <ArrowRight className="size-3.5" /></Link>
          </div>
        </ChartCard>
      </div>
    </div>
  );
}
