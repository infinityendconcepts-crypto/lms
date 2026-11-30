import Link from "next/link";
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Landmark,
  ReceiptText,
  XCircle,
} from "lucide-react";
import { db } from "@/lib/db";
import { ActionNotice } from "@/components/admin/ActionNotice";
import { SubmitButton } from "@/components/SubmitButton";
import { Badge, EmptyState, StatusBadge, Tabs } from "@/components/ui";
import {
  reviewPaymentAction,
  saveBillingSettingsAction,
  savePaymentGatewaysAction,
} from "@/lib/actions/billing-admin";
import { getBillingSettings, getPublicGatewaySettings } from "@/lib/billing-config";
import { requirePlatformAdmin } from "@/lib/platform-access";
import {
  BILLING_INTERVALS,
  BILLING_INTERVAL_LABELS,
  PAYMENT_GATEWAYS,
  gatewayLabel,
  isBillingInterval,
  type PaymentGateway,
} from "@/lib/plans";
import { formatDate, formatMoney } from "@/lib/utils";
import { redirect } from "next/navigation";

export const metadata = { title: "Payments & billing · Platform admin" };
export const dynamic = "force-dynamic";

type Tab = "overview" | "requests";

const TABS: Tab[] = ["overview", "requests"];

const GATEWAY_ICONS: Record<PaymentGateway, typeof Landmark> = {
  BANK: Landmark,
  PAYPAL: CreditCard,
  YOCO: Banknote,
};

function tabHref(tab: Tab) {
  return `/admin/billing?tab=${tab}`;
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; tab?: string }>;
}) {
  const sp = await searchParams;
  if (sp.tab === "invoices") redirect("/admin/finance?tab=invoices");
  await requirePlatformAdmin("platform.billing.manage");
  const requestedTab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : null;
  const tab = requestedTab ?? "overview";

  const [gateways, billing, pendingPayments, recentPayments] = await Promise.all([
    getPublicGatewaySettings(),
    getBillingSettings(),
    db.payment.findMany({
      where: { status: "PENDING" },
      include: { tenant: { select: { name: true, slug: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.payment.findMany({
      include: {
        tenant: { select: { name: true } },
        reviewedBy: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 12,
    }),
  ]);

  const tabs = [
    { href: tabHref("overview"), label: "Gateways & defaults" },
    {
      href: tabHref("requests"),
      label: "Payment requests",
      count: pendingPayments.length,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6 lg:py-4">
      <ActionNotice saved={sp.saved} error={sp.error} />

      <div className="mt-6 mb-4">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <CreditCard className="size-4 text-brand-500" /> Payments & billing
        </h2>
        <p className="mt-0.5 text-[11px] text-slate-400">
          Configure payment channels and confirm received payments. Invoices, subscriptions and
          payment history live in{" "}
          <Link href="/admin/finance" className="font-semibold text-brand-600 hover:underline">
            Finance
          </Link>
          . Secrets are encrypted at rest and never shown again.
        </p>
      </div>

      <Tabs items={tabs} current={tabHref(tab)} />

      {tab === "overview" && (
        <div className="grid gap-4 xl:grid-cols-[1.45fr_1fr]">
          <form action={savePaymentGatewaysAction} className="card overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
              <span className="text-xs font-bold text-slate-800">Payment gateways</span>
              <span className="text-[10px] font-normal text-slate-400">
                {PAYMENT_GATEWAYS.filter((id) => gateways[id].enabled).length} of 3 enabled
              </span>
            </div>
            {PAYMENT_GATEWAYS.map((id) => {
              const Icon = GATEWAY_ICONS[id];
              const gateway = gateways[id];
              const prefix = id.toLowerCase();
              return (
                <details key={id} className="border-b border-slate-100" open={id === "BANK"}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
                    <span className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <Icon className="size-4 text-slate-400" /> {gateway.label}
                    </span>
                    <Badge tone={gateway.enabled ? "green" : "slate"}>
                      {gateway.enabled ? "Enabled" : "Disabled"}
                    </Badge>
                  </summary>
                  <div className="space-y-3 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
                    <label className="flex items-center gap-2 text-[11px] font-medium text-slate-600">
                      <input
                        type="checkbox"
                        name={`${prefix}_enabled`}
                        defaultChecked={gateway.enabled}
                        className="size-3.5"
                      />
                      Offer this gateway on the billing page
                    </label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="label" htmlFor={`${prefix}-label`}>
                          Display label
                        </label>
                        <input
                          id={`${prefix}-label`}
                          name={`${prefix}_label`}
                          defaultValue={gateway.label}
                          className="input"
                        />
                      </div>
                      <div>
                        <label className="label" htmlFor={`${prefix}-account`}>
                          {id === "BANK"
                            ? "Bank details"
                            : id === "PAYPAL"
                              ? "PayPal account"
                              : "Yoco account"}
                        </label>
                        <input
                          id={`${prefix}-account`}
                          name={`${prefix}_account`}
                          defaultValue={gateway.account}
                          placeholder={
                            id === "BANK"
                              ? "Bank, branch, account number, account name"
                              : id === "PAYPAL"
                                ? "business@example.com"
                                : "Yoco merchant ID"
                          }
                          className="input"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="label" htmlFor={`${prefix}-instructions`}>
                        Customer instructions
                      </label>
                      <textarea
                        id={`${prefix}-instructions`}
                        name={`${prefix}_instructions`}
                        rows={2}
                        defaultValue={gateway.instructions}
                        className="textarea text-[12px]"
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="label" htmlFor={`${prefix}-checkoutUrl`}>
                          Checkout / payment link
                        </label>
                        <input
                          id={`${prefix}-checkoutUrl`}
                          name={`${prefix}_checkoutUrl`}
                          type="url"
                          defaultValue={gateway.checkoutUrl}
                          placeholder="https://…"
                          className="input"
                        />
                      </div>
                      <div>
                        <label className="label" htmlFor={`${prefix}-publicKey`}>
                          {id === "YOCO"
                            ? "Public key / client ID"
                            : "Public identifier (optional)"}
                        </label>
                        <input
                          id={`${prefix}-publicKey`}
                          name={`${prefix}_publicKey`}
                          defaultValue={gateway.publicKey}
                          className="input"
                        />
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                      <div>
                        <label className="label" htmlFor={`${prefix}-secret`}>
                          Secret / API key
                        </label>
                        <input
                          id={`${prefix}-secret`}
                          name={`${prefix}_secret`}
                          type="password"
                          autoComplete="new-password"
                          placeholder={
                            gateway.hasSecret ? `Stored: ${gateway.secretHint}` : "Not set"
                          }
                          className="input"
                        />
                        <p className="mt-1 text-[10px] text-slate-400">
                          Leave blank to keep the stored key. Used only for server-side verification.
                        </p>
                      </div>
                      <label className="flex items-end gap-2 pb-2 text-[11px] text-slate-600">
                        <input
                          type="checkbox"
                          name={`${prefix}_sandbox`}
                          defaultChecked={gateway.sandbox}
                          className="size-3.5"
                        />
                        Sandbox
                      </label>
                    </div>
                  </div>
                </details>
              );
            })}
            <div className="px-5 py-4">
              <SubmitButton pendingText="Saving gateways…">Save payment gateways</SubmitButton>
            </div>
          </form>

          <div className="space-y-4">
            <form action={saveBillingSettingsAction} className="card space-y-3 p-5">
              <div>
                <h3 className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <ReceiptText className="size-4 text-brand-500" /> Recurring billing defaults
                </h3>
                <p className="mt-0.5 text-[10px] text-slate-400">
                  Applies to new workspaces and plan switches.
                </p>
              </div>
              <div>
                <label className="label" htmlFor="defaultInterval">
                  Default interval
                </label>
                <select
                  id="defaultInterval"
                  name="defaultInterval"
                  defaultValue={billing.defaultInterval}
                  className="select"
                >
                  {BILLING_INTERVALS.map((interval) => (
                    <option key={interval} value={interval}>
                      {BILLING_INTERVAL_LABELS[interval]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="trialDays">
                    Trial days
                  </label>
                  <input
                    id="trialDays"
                    name="trialDays"
                    type="number"
                    min={1}
                    max={365}
                    defaultValue={billing.trialDays}
                    className="input"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="invoiceDueDays">
                    Payment due days
                  </label>
                  <input
                    id="invoiceDueDays"
                    name="invoiceDueDays"
                    type="number"
                    min={1}
                    max={90}
                    defaultValue={billing.invoiceDueDays}
                    className="input"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  name="allowIntervalSelection"
                  defaultChecked={billing.allowIntervalSelection}
                  className="size-3.5"
                />
                Let workspace owners choose their own interval
              </label>
              <SubmitButton variant="secondary" className="w-full" pendingText="Saving…">
                Save billing defaults
              </SubmitButton>
            </form>

            <section className="card p-5">
              <h3 className="text-xs font-bold text-slate-800">How confirmation works</h3>
              <ol className="mt-2 space-y-2 text-[11px] leading-5 text-slate-500">
                <li>1. An owner picks a plan, gateway and interval.</li>
                <li>2. The subscription becomes “Pending payment” and an invoice is recorded.</li>
                <li>3. The workspace pays through the configured channel and can ping the team.</li>
                <li>4. Confirm receipt here to activate the plan and notify the workspace.</li>
              </ol>
              <Link
                href="/admin/logs"
                className="mt-3 inline-block text-[11px] font-semibold text-brand-600 hover:underline"
              >
                Review billing events in logs →
              </Link>
            </section>
          </div>
        </div>
      )}

      {tab === "requests" && (
        <div className="space-y-6">
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
              <h3 className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <CheckCircle2 className="size-4 text-brand-500" /> Payments awaiting confirmation
              </h3>
              <Badge tone={pendingPayments.length ? "amber" : "slate"}>
                {pendingPayments.length} pending
              </Badge>
            </div>
            {pendingPayments.length === 0 ? (
              <EmptyState
                icon={<ReceiptText className="size-5" />}
                title="Nothing to confirm"
                description="New payment requests from workspaces will appear here."
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {pendingPayments.map((payment) => (
                  <div key={payment.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-slate-900">{payment.invoiceNumber}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {payment.tenant.name} · {payment.plan.toLowerCase()} ·{" "}
                          {BILLING_INTERVAL_LABELS[
                            isBillingInterval(payment.billingInterval)
                              ? payment.billingInterval
                              : "MONTHLY"
                          ]}{" "}
                          · {gatewayLabel(payment.gateway)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-bold text-slate-900">
                          {formatMoney(payment.amount, payment.currency)}
                        </p>
                        <p className="text-[10px] text-slate-400">Due {formatDate(payment.dueAt)}</p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                      <span>Requested {formatDate(payment.createdAt, true)}</span>
                      {payment.note && (
                        <span className="rounded bg-slate-100 px-2 py-0.5">{payment.note}</span>
                      )}
                      {payment.checkoutUrl && (
                        <a
                          href={payment.checkoutUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 font-semibold text-brand-600 hover:underline"
                        >
                          Payment link <ExternalLink className="size-3" />
                        </a>
                      )}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <form action={reviewPaymentAction}>
                        <input type="hidden" name="paymentId" value={payment.id} />
                        <input type="hidden" name="decision" value="CONFIRMED" />
                        <SubmitButton
                          variant="secondary"
                          className="btn-sm"
                          pendingText="Confirming…"
                        >
                          <CheckCircle2 className="size-3.5" /> Confirm received
                        </SubmitButton>
                      </form>
                      <form action={reviewPaymentAction} className="flex items-center gap-1.5">
                        <input type="hidden" name="paymentId" value={payment.id} />
                        <input type="hidden" name="decision" value="REJECTED" />
                        <input
                          name="note"
                          placeholder="Reason (optional)"
                          className="input h-8 w-44 py-0 text-[11px]"
                        />
                        <SubmitButton
                          variant="ghost"
                          className="btn-sm text-rose-600"
                          pendingText="…"
                        >
                          <XCircle className="size-3.5" /> Reject
                        </SubmitButton>
                      </form>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-3.5">
              <h3 className="text-xs font-bold text-slate-800">Recent payment records</h3>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Workspace</th>
                    <th>Gateway</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Reviewed</th>
                  </tr>
                </thead>
                <tbody>
                  {recentPayments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-xs text-slate-400">
                        No payment records yet.
                      </td>
                    </tr>
                  ) : (
                    recentPayments.map((payment) => (
                      <tr key={payment.id}>
                        <td className="font-mono text-[11px] font-semibold text-slate-800">
                          {payment.invoiceNumber}
                        </td>
                        <td className="text-[11px] text-slate-600">{payment.tenant.name}</td>
                        <td className="text-[11px] text-slate-600">{gatewayLabel(payment.gateway)}</td>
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

    </div>
  );
}
