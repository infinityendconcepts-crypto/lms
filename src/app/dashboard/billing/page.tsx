import Link from "next/link";
import {
  ArrowRight,
  Check,
  Clock,
  CreditCard,
  Database,
  ExternalLink,
  GraduationCap,
  HardDrive,
  Info,
  Receipt,
  Sparkles,
  Users,
} from "lucide-react";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant";
import {
  cancelPendingPaymentAction,
  cancelPlanAction,
  notifyPaymentAction,
  selectPlanAction,
} from "@/lib/actions/billing";
import { Badge, PageHeader, Progress, StatusBadge } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { getPlanState } from "@/lib/usage";
import { getPlanList } from "@/lib/plan-catalog";
import { getBillingSettings, getPublicGatewaySettings } from "@/lib/billing-config";
import {
  BILLING_INTERVAL_LABELS,
  PAYMENT_GATEWAYS,
  currencyFor,
  gatewayLabel,
  isBillingInterval,
  limitLabel,
  priceForInterval,
  trialDaysLeft,
  type BillingInterval,
} from "@/lib/plans";
import { formatBytes } from "@/lib/storage";
import { formatDate, formatMoney } from "@/lib/utils";

export const metadata = { title: "Billing & plan" };

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{
    upgraded?: string;
    trial?: string;
    canceled?: string;
    resumed?: string;
    pending?: string;
    notified?: string;
    promo?: string;
    error?: string;
  }>;
}) {
  const sp = await searchParams;
  const ctx = await requireTenant("ADMIN");
  const [state, plans, gateways, billing, payments] = await Promise.all([
    getPlanState(ctx.tenant.id),
    getPlanList(),
    getPublicGatewaySettings(),
    getBillingSettings(),
    db.payment.findMany({
      where: { tenantId: ctx.tenant.id },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
  ]);
  const sub = state.subscription;
  const owner = ctx.role === "OWNER";
  const currency = currencyFor(ctx.tenant.currency);
  const trialLeft = sub?.status === "TRIALING" ? trialDaysLeft(sub.currentPeriodEnd) : 0;
  const currentInterval: BillingInterval =
    sub && isBillingInterval(sub.billingInterval) ? sub.billingInterval : billing.defaultInterval;
  const pending = payments.find((payment) => payment.status === "PENDING");
  const enabledGateways = PAYMENT_GATEWAYS.filter((id) => gateways[id].enabled).map((id) => ({
    id,
    ...gateways[id],
  }));

  const storageMb = state.usage.storageBytes / 1024 / 1024;
  const storagePct = Math.min(100, Math.round((storageMb / state.plan.storageMb) * 100));

  return (
    <div>
      <PageHeader
        eyebrow="Commercial"
        title="Billing & plan"
        subtitle="Choose a plan, gateway and billing interval. Payments stay pending until the platform team confirms receipt."
        actions={
          <Link href="/dashboard/settings" className="btn-secondary btn-sm">
            Workspace settings
          </Link>
        }
      />

      {(sp.upgraded || sp.canceled || sp.resumed || sp.notified || sp.error) && (
        <div
          className={`mb-5 rounded-xl border px-4 py-3 text-sm ${
            sp.error
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {sp.error
            ? decodeURIComponent(sp.error)
            : sp.upgraded
              ? `${sp.trial ? `Your ${sp.trial}-day trial` : `Your ${sp.upgraded[0]}${sp.upgraded.slice(1).toLowerCase()} plan`} is ready.${
                  sp.promo ? ` Promo ${sp.promo} was applied.` : ""
                }`
              : sp.notified
                ? "The platform team has been asked to check your payment."
                : sp.canceled
                  ? "Your plan and pending payment request were canceled."
                  : "Cancellation reversed — your plan stays active."}
        </div>
      )}

      {pending && (
        <section className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-amber-700">
                <Clock className="size-3.5" /> Payment awaiting confirmation
              </p>
              <h2 className="mt-1 text-lg font-bold text-slate-900">{pending.invoiceNumber}</h2>
              <p className="mt-0.5 text-[11px] text-amber-800">
                {gatewayLabel(pending.gateway)} · due {formatDate(pending.dueAt)} · reference{" "}
                <span className="font-mono font-semibold">{pending.reference}</span>
              </p>
            </div>
            <p className="text-2xl font-bold text-slate-900">
              {formatMoney(pending.amount, pending.currency)}
            </p>
          </div>
          <p className="mt-3 text-xs leading-5 text-amber-900">
            {gateways[pending.gateway as keyof typeof gateways]?.instructions ||
              "Complete payment through the configured gateway, then tell the platform team."}
          </p>
          {gateways[pending.gateway as keyof typeof gateways]?.account && (
            <p className="mt-2 rounded-lg border border-amber-200 bg-white/70 px-3 py-2 font-mono text-[11px] text-slate-700">
              {gateways[pending.gateway as keyof typeof gateways].account}
            </p>
          )}
          {pending.checkoutUrl && (
            <a
              href={pending.checkoutUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-1 text-[11px] font-bold text-brand-600 hover:underline"
            >
              Open payment link <ExternalLink className="size-3" />
            </a>
          )}
          {owner && (
            <div className="mt-4 flex flex-wrap gap-2">
              <form action={notifyPaymentAction} className="flex flex-1 items-center gap-2">
                <input type="hidden" name="paymentId" value={pending.id} />
                <input
                  name="note"
                  placeholder="Paid today? Add a note for the platform team"
                  className="input h-9 min-w-56 flex-1 py-1 text-[11px]"
                />
                <SubmitButton variant="secondary" className="btn-sm" pendingText="Sending…">
                  Notify platform team
                </SubmitButton>
              </form>
              <form action={cancelPendingPaymentAction}>
                <input type="hidden" name="paymentId" value={pending.id} />
                <SubmitButton
                  variant="ghost"
                  className="btn-sm text-rose-600"
                  confirm="Cancel this payment request?"
                  pendingText="…"
                >
                  Cancel request
                </SubmitButton>
              </form>
            </div>
          )}
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <section className="relative overflow-hidden rounded-2xl bg-slate-900 p-6 text-white">
          <div
            className="pointer-events-none absolute inset-0 opacity-40"
            style={{
              background:
                "radial-gradient(circle at 90% 0%, #6366f1, transparent 45%), radial-gradient(circle at 5% 100%, #8b5cf6, transparent 45%)",
            }}
          />
          <div className="relative">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-indigo-200">
                  Current plan
                </p>
                <h2 className="mt-1 text-2xl font-bold">{state.plan.name}</h2>
                <p className="mt-0.5 text-xs text-slate-300">{state.plan.tagline}</p>
              </div>
              <div className="text-right">
                <p className="text-3xl font-bold">
                  {formatMoney(
                    sub?.effectivePrice ?? priceForInterval(state.plan, currency, currentInterval),
                    currency,
                    { decimals: 0 }
                  )}
                  <span className="text-sm font-medium text-slate-300">
                    /{BILLING_INTERVAL_LABELS[currentInterval].toLowerCase()}
                  </span>
                  {sub?.promoCode && (
                    <span className="mt-1 block text-[11px] font-medium text-emerald-300">
                      Promo {sub.promoCode} applied
                    </span>
                  )}
                </p>
                {sub && <StatusBadge status={sub.status} />}
              </div>
            </div>

            {trialLeft > 0 && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-300/30 bg-amber-400/10 px-3.5 py-2.5 text-xs text-amber-100">
                <Sparkles className="size-4 shrink-0" />
                <span>
                  <b>{trialLeft} days left</b> in your {state.plan.name} trial. Choose a plan before{" "}
                  {formatDate(sub?.currentPeriodEnd ?? null)} to keep everything running.
                </span>
              </div>
            )}

            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-white/10 p-3">
                <p className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-slate-300">
                  <Users className="size-3" /> Learners
                </p>
                <p className="mt-1 text-lg font-bold">
                  {state.usage.students}
                  <span className="text-xs font-medium text-slate-300">
                    {" "}
                    / {limitLabel(state.plan.seats)}
                  </span>
                </p>
              </div>
              <div className="rounded-xl bg-white/10 p-3">
                <p className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-slate-300">
                  <GraduationCap className="size-3" /> Courses
                </p>
                <p className="mt-1 text-lg font-bold">
                  {state.usage.courses}
                  <span className="text-xs font-medium text-slate-300">
                    {" "}
                    / {limitLabel(state.plan.courses)}
                  </span>
                </p>
              </div>
              <div className="rounded-xl bg-white/10 p-3">
                <p className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-slate-300">
                  <HardDrive className="size-3" /> Storage
                </p>
                <p className="mt-1 text-lg font-bold">{formatBytes(state.usage.storageBytes)}</p>
              </div>
            </div>

            <div className="mt-3">
              <div className="mb-1 flex justify-between text-[10px] text-slate-300">
                <span>Storage used</span>
                <span>
                  {storagePct}% of {formatBytes(state.plan.storageMb * 1024 * 1024)}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/15">
                <div className="h-full rounded-full bg-white/70" style={{ width: `${Math.max(2, storagePct)}%` }} />
              </div>
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div className="card-pad">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Receipt className="size-4 text-slate-400" /> Subscription
            </h2>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Plan</dt>
                <dd className="font-semibold text-slate-800">{state.plan.name}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Status</dt>
                <dd>{sub ? <StatusBadge status={sub.status} /> : <span className="text-slate-800">none</span>}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Billing interval</dt>
                <dd className="font-semibold text-slate-800">{BILLING_INTERVAL_LABELS[currentInterval]}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Seats</dt>
                <dd className="font-semibold text-slate-800">
                  {state.usage.students} used · {limitLabel(state.plan.seats)} included
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">{pending ? "Payment due" : "Renews"}</dt>
                <dd className="font-semibold text-slate-800">
                  {pending ? formatDate(pending.dueAt) : sub?.currentPeriodEnd ? formatDate(sub.currentPeriodEnd) : "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Payment method</dt>
                <dd className="font-semibold text-slate-800">
                  {gatewayLabel(pending?.gateway ?? sub?.paymentGateway)}
                </dd>
              </div>
            </dl>
            {sub?.cancelAtPeriodEnd && !pending && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                Cancels on {formatDate(sub.currentPeriodEnd)}. You can resume any time.
              </div>
            )}
            {owner && !pending ? (
              <form action={cancelPlanAction} className="mt-3">
                <input type="hidden" name="cancel" value={sub?.cancelAtPeriodEnd ? "0" : "1"} />
                <SubmitButton variant="secondary" className="btn-sm w-full">
                  {sub?.cancelAtPeriodEnd ? "Resume subscription" : "Cancel at period end"}
                </SubmitButton>
              </form>
            ) : !owner ? (
              <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[10px] text-slate-500">
                Only the workspace owner can change billing.
              </p>
            ) : null}
          </div>

          <div className="card-pad">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Database className="size-4 text-slate-400" /> Usage this period
            </h2>
            <div className="mt-3 space-y-3">
              <div>
                <div className="mb-1 flex justify-between text-[10px] text-slate-500">
                  <span>Learner seats</span>
                  <span>{state.usage.students} active</span>
                </div>
                <Progress
                  value={
                    state.plan.seats === null
                      ? 5
                      : Math.min(100, (state.usage.students / state.plan.seats) * 100)
                  }
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[10px] text-slate-500">
                  <span>Courses</span>
                  <span>{state.usage.courses} created</span>
                </div>
                <Progress
                  value={
                    state.plan.courses === null
                      ? 5
                      : Math.min(100, (state.usage.courses / state.plan.courses) * 100)
                  }
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[10px] text-slate-500">
                  <span>Graded submissions</span>
                  <span>{state.usage.submissions} total</span>
                </div>
                <Progress value={Math.min(100, state.usage.submissions)} />
              </div>
            </div>
          </div>
        </section>
      </div>

      <div className="mt-8 mb-3 flex items-end justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Choose a plan</h2>
          <p className="text-[11px] text-slate-500">
            Every plan includes all nine question types, math rendering, auto-grading and secure files.
          </p>
        </div>
        <span className="hidden text-[10px] text-slate-400 sm:block">
          {billing.trialDays}-day trial on signup
        </span>
      </div>

      {enabledGateways.length === 0 && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[11px] text-amber-800">
          <Info className="size-4 shrink-0" /> No payment gateway is enabled. Ask the platform team to
          configure one in Payments & billing.
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {plans.map((plan) => {
          const current = plan.id === state.plan.id && !pending;
          return (
            <div
              key={plan.id}
              className={`card relative flex flex-col overflow-hidden p-5 ${
                current ? "ring-2 ring-brand-500" : ""
              }`}
            >
              {plan.id === "GROWTH" && !current && (
                <span className="absolute top-4 right-4 rounded-full bg-brand-600 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                  Popular
                </span>
              )}
              <h3 className="text-sm font-bold text-slate-900">{plan.name}</h3>
              <p className="mt-0.5 text-[11px] leading-5 text-slate-500">{plan.tagline}</p>
              <p className="mt-3 text-2xl font-bold text-slate-900">
                {formatMoney(priceForInterval(plan, currency, currentInterval), currency, {
                  decimals: 0,
                })}
                <span className="text-xs font-medium text-slate-400">
                  /{BILLING_INTERVAL_LABELS[currentInterval].toLowerCase()}
                </span>
              </p>
              <ul className="mt-3 flex-1 space-y-1.5">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-1.5 text-[11px] leading-5 text-slate-600">
                    <Check className="mt-0.5 size-3 shrink-0 text-emerald-500" />
                    {feature}
                  </li>
                ))}
              </ul>
              <div className="mt-4">
                {current ? (
                  <span className="btn-secondary btn-sm w-full cursor-default opacity-70">
                    <Check className="size-3.5" /> Current plan
                  </span>
                ) : owner && !pending && enabledGateways.length > 0 ? (
                  <form action={selectPlanAction} className="space-y-2">
                    <input type="hidden" name="plan" value={plan.id} />
                    <div className="grid grid-cols-2 gap-1.5">
                      {billing.allowIntervalSelection ? (
                        <select
                          name="interval"
                          defaultValue={currentInterval}
                          className="select h-9 py-1 text-[11px]"
                          aria-label={`Billing interval for ${plan.name}`}
                        >
                          {(
                            [
                              "MONTHLY",
                              "QUARTERLY",
                              "ANNUAL",
                            ] as BillingInterval[]
                          ).map((interval) => (
                            <option key={interval} value={interval}>
                              {BILLING_INTERVAL_LABELS[interval]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input type="hidden" name="interval" value={billing.defaultInterval} />
                      )}
                      <select
                        name="gateway"
                        defaultValue={
                          enabledGateways.some((gateway) => gateway.id === sub?.paymentGateway)
                            ? sub?.paymentGateway ?? enabledGateways[0].id
                            : enabledGateways[0].id
                        }
                        className="select h-9 py-1 text-[11px]"
                        aria-label={`Gateway for ${plan.name}`}
                      >
                        {enabledGateways.map((gateway) => (
                          <option key={gateway.id} value={gateway.id}>
                            {gateway.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      name="promoCode"
                      placeholder="Promo code (optional)"
                      aria-label={`Promo code for ${plan.name}`}
                      className="input h-9 py-1 text-[11px] uppercase"
                    />
                    <SubmitButton variant="secondary" className="w-full" pendingText="Creating request…">
                      Switch to {plan.name} <ArrowRight className="size-3.5" />
                    </SubmitButton>
                  </form>
                ) : (
                  <span className="btn-secondary btn-sm w-full cursor-not-allowed opacity-60">
                    {pending ? "Payment pending" : owner ? "Gateway required" : "Owner action"}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <section className="card mt-8 overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-3.5">
          <h2 className="text-sm font-bold text-slate-900">Payment history</h2>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Plan</th>
                <th>Gateway</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-xs text-slate-400">
                    No payment requests yet.
                  </td>
                </tr>
              ) : (
                payments.map((payment) => (
                  <tr key={payment.id}>
                    <td className="font-mono text-[11px] font-semibold text-slate-800">
                      {payment.invoiceNumber}
                    </td>
                    <td className="text-[11px] capitalize text-slate-600">{payment.plan.toLowerCase()}</td>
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
                    <td className="text-[11px] text-slate-500">{formatDate(payment.createdAt, true)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="mt-6 flex flex-col gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-[11px] text-slate-500 sm:flex-row sm:items-center sm:justify-between">
        <span className="flex items-center gap-2">
          <CreditCard className="size-4 text-slate-400" />
          Payment requests are recorded here and activate only after the platform team confirms
          receipt through {enabledGateways.map((gateway) => gateway.label).join(", ") || "a configured gateway"}.
        </span>
        <div className="flex flex-wrap gap-1.5">
          {enabledGateways.map((gateway) => (
            <Badge key={gateway.id} tone={gateway.sandbox ? "amber" : "brand"}>
              {gateway.label}
              {gateway.sandbox ? " · sandbox" : ""}
            </Badge>
          ))}
        </div>
      </div>
    </div>
  );
}
