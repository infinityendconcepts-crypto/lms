import Link from "next/link";
import {
  ArrowUpRight,
  Building2,
  CalendarPlus,
  Plus,
  Settings2,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { db } from "@/lib/db";
import {
  createAdminWorkspaceAction,
  extendTrialAction,
  toggleTenantSuspendedAction,
  updateSubscriptionAction,
  updateTenantPlanAction,
  updateWorkspaceAction,
} from "@/lib/actions/admin";
import { Badge, StatusBadge } from "@/components/ui";
import { WorkspaceLogo } from "@/components/WorkspaceLogo";
import { WorkspaceLogoUpload } from "@/components/WorkspaceLogoUpload";
import { SubmitButton } from "@/components/SubmitButton";
import { ActionNotice } from "@/components/admin/ActionNotice";
import {
  BILLING_INTERVALS,
  BILLING_INTERVAL_LABELS,
  CURRENCIES,
  CURRENCY_LABELS,
  DEFAULT_CURRENCY,
  PAYMENT_GATEWAYS,
  PAYMENT_GATEWAY_LABELS,
  currencyFor,
  isBillingInterval,
  priceForInterval,
  trialDaysLeft,
} from "@/lib/plans";
import { getDefaultPlan, getPlanCatalog } from "@/lib/plan-catalog";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { formatDate, formatMoney } from "@/lib/utils";

export const metadata = { title: "Workspaces · Platform admin" };
export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  await requirePlatformAdmin("platform.workspaces.manage");
  const sp = await searchParams;
  const [tenants, planCatalog, defaultPlan] = await Promise.all([
    db.tenant.findMany({
      include: {
        subscription: true,
        _count: { select: { memberships: true, courses: true, assessments: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    getPlanCatalog(),
    getDefaultPlan(),
  ]);
  const plans = Object.values(planCatalog);
  return (
    <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6 lg:py-4">
        <ActionNotice saved={sp.saved} error={sp.error} />
        <section id="workspaces" className="mt-6 scroll-mt-24">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Building2 className="size-4 text-brand-500" /> Workspaces
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Create workspaces, edit details, manage subscriptions and suspend access.
              </p>
            </div>
            <details className="group relative">
              <summary className="btn-primary btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <Plus className="size-3.5" /> New workspace
              </summary>
              <form
                action={createAdminWorkspaceAction}
                className="card-pad absolute right-0 z-20 mt-2 w-[min(34rem,calc(100vw-2rem))] space-y-3 shadow-xl"
              >
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Create a workspace</h3>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Leave owner email blank to add yourself as the owner.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="admin-workspace-name">
                      Workspace name
                    </label>
                    <input
                      id="admin-workspace-name"
                      name="name"
                      required
                      minLength={2}
                      maxLength={80}
                      placeholder="Riverside School"
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="admin-workspace-slug">
                      Slug <span className="font-normal text-slate-400">(optional)</span>
                    </label>
                    <input
                      id="admin-workspace-slug"
                      name="slug"
                      placeholder="riverside"
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="admin-workspace-kind">
                      Type
                    </label>
                    <select id="admin-workspace-kind" name="kind" className="select">
                      <option value="SCHOOL">School</option>
                      <option value="TEACHER">Solo teacher</option>
                      <option value="CRECHE">Creche</option>
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="admin-workspace-currency">
                      Currency
                    </label>
                    <select
                      id="admin-workspace-currency"
                      name="currency"
                      defaultValue={DEFAULT_CURRENCY}
                      className="select"
                    >
                      {CURRENCIES.map((code) => (
                        <option key={code} value={code}>
                          {code} · {CURRENCY_LABELS[code]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="admin-workspace-owner">
                      Owner email
                    </label>
                    <input
                      id="admin-workspace-owner"
                      name="ownerEmail"
                      type="email"
                      placeholder="existing@user.com"
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="admin-workspace-plan">
                      Plan
                    </label>
                    <select
                      id="admin-workspace-plan"
                      name="plan"
                      defaultValue={defaultPlan.id}
                      className="select"
                    >
                      {plans.map((plan) => (
                        <option key={plan.id} value={plan.id}>
                          {plan.name} ·{" "}
                          {formatMoney(
                            priceForInterval(plan, DEFAULT_CURRENCY, plan.billingInterval),
                            DEFAULT_CURRENCY,
                            { decimals: 0 }
                          )}
                          /{BILLING_INTERVAL_LABELS[plan.billingInterval].toLowerCase()}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="admin-workspace-status">
                      Subscription status
                    </label>
                    <select id="admin-workspace-status" name="status" defaultValue="TRIALING" className="select">
                      <option value="TRIALING">Trialing</option>
                      <option value="ACTIVE">Active</option>
                    </select>
                  </div>
                </div>
                <SubmitButton className="w-full" pendingText="Creating…">
                  <Plus className="size-3.5" /> Create workspace
                </SubmitButton>
              </form>
            </details>
          </div>

          <div className="space-y-2">
            {tenants.map((tenant) => {
              const plan = planCatalog[tenant.subscription?.plan ?? ""] ?? defaultPlan;
              const days = trialDaysLeft(tenant.trialEndsAt);
              const showTrial = days > 0 && (tenant.subscription?.status ?? "TRIALING") === "TRIALING";
              return (
                <div
                  key={tenant.id}
                  className={`card overflow-hidden ${tenant.suspended ? "border-rose-200 bg-rose-50/30" : ""}`}
                >
                  <div className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <WorkspaceLogo
                        tenant={{
                          id: tenant.id,
                          name: tenant.name,
                          logoUrl: tenant.logoUrl,
                          brandColor: tenant.brandColor,
                          updatedAt: tenant.logoUpdatedAt?.toISOString() ?? null,
                        }}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-bold text-slate-900">{tenant.name}</p>
                          <Badge tone={tenant.kind === "SCHOOL" ? "brand" : tenant.kind === "CRECHE" ? "amber" : "sky"}>
                            {tenant.kind === "SCHOOL" ? "School" : tenant.kind === "CRECHE" ? "Creche" : "Teacher"}
                          </Badge>
                          {tenant.suspended && <Badge tone="red">Suspended</Badge>}
                          {showTrial && <Badge tone="amber">Trial · {days}d left</Badge>}
                          {tenant.subscription && <StatusBadge status={tenant.subscription.status} />}
                          {tenant.subscription?.cancelAtPeriodEnd && (
                            <Badge tone="amber">Cancels at period end</Badge>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          /{tenant.slug} · {tenant._count.memberships} members · {tenant._count.courses} courses ·{" "}
                          {tenant._count.assessments} assessments · joined {formatDate(tenant.createdAt)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {plan.name} ·{" "}
                          {formatMoney(
                            tenant.subscription?.effectivePrice ??
                              priceForInterval(
                                plan,
                                currencyFor(tenant.currency),
                                isBillingInterval(tenant.subscription?.billingInterval)
                                  ? tenant.subscription!.billingInterval
                                  : plan.billingInterval
                              ),
                            currencyFor(tenant.currency),
                            { decimals: 0 }
                          )}
                          /
                          {BILLING_INTERVAL_LABELS[
                            isBillingInterval(tenant.subscription?.billingInterval)
                              ? tenant.subscription!.billingInterval
                              : plan.billingInterval
                          ].toLowerCase()}{" "}
                          ·{" "}
                          {tenant.subscription?.seats ?? plan.seats ?? "∞"} seats
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <form action={updateTenantPlanAction} className="flex items-center gap-1.5">
                        <input type="hidden" name="tenantId" value={tenant.id} />
                        <select
                          name="plan"
                          defaultValue={tenant.subscription?.plan ?? defaultPlan.id}
                          className="select h-8 w-28 py-0 text-[11px]"
                          aria-label={`Plan for ${tenant.name}`}
                        >
                          {plans.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                        <select
                          name="status"
                          defaultValue={tenant.subscription?.status ?? "TRIALING"}
                          className="select h-8 w-28 py-0 text-[11px]"
                          aria-label={`Status for ${tenant.name}`}
                        >
                          <option value="TRIALING">Trialing</option>
                          <option value="ACTIVE">Active</option>
                          <option value="PENDING_PAYMENT">Pending payment</option>
                          <option value="PAST_DUE">Past due</option>
                          <option value="CANCELED">Canceled</option>
                        </select>
                        <SubmitButton variant="secondary" className="btn-sm" pendingText="…">
                          Save
                        </SubmitButton>
                      </form>
                      <form action={extendTrialAction}>
                        <input type="hidden" name="tenantId" value={tenant.id} />
                        <input type="hidden" name="days" value="14" />
                        <SubmitButton variant="ghost" className="btn-sm" pendingText="…">
                          <CalendarPlus className="size-3.5" /> +14d trial
                        </SubmitButton>
                      </form>
                      <form action={toggleTenantSuspendedAction}>
                        <input type="hidden" name="tenantId" value={tenant.id} />
                        <SubmitButton
                          variant={tenant.suspended ? "secondary" : "ghost"}
                          className="btn-sm"
                          pendingText="…"
                        >
                          {tenant.suspended ? (
                            <>
                              <ShieldCheck className="size-3.5" /> Restore
                            </>
                          ) : (
                            <>
                              <ShieldOff className="size-3.5" /> Suspend
                            </>
                          )}
                        </SubmitButton>
                      </form>
                      <Link
                        href={`/dashboard/settings?tenant=${tenant.id}`}
                        className="btn-ghost btn-sm"
                        title="Inspect workspace administration"
                      >
                        <ArrowUpRight className="size-3.5" />
                      </Link>
                    </div>
                  </div>

                  <details className="group border-t border-slate-100 bg-slate-50/50">
                    <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-[11px] font-semibold text-slate-500 hover:text-slate-800 [&::-webkit-details-marker]:hidden">
                      <Settings2 className="size-3.5" /> Workspace & subscription details
                      <span className="ml-auto text-[10px] font-normal text-slate-400 group-open:hidden">Show</span>
                      <span className="ml-auto hidden text-[10px] font-normal text-slate-400 group-open:inline">Hide</span>
                    </summary>
                    <div className="grid gap-4 border-t border-slate-100 p-4 lg:grid-cols-2">
                      <form action={updateWorkspaceAction} className="space-y-3">
                        <input type="hidden" name="tenantId" value={tenant.id} />
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Workspace</p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div>
                            <label className="label" htmlFor={`workspace-name-${tenant.id}`}>
                              Name
                            </label>
                            <input
                              id={`workspace-name-${tenant.id}`}
                              name="name"
                              defaultValue={tenant.name}
                              required
                              className="input"
                            />
                          </div>
                          <div>
                            <label className="label" htmlFor={`workspace-slug-${tenant.id}`}>
                              Slug
                            </label>
                            <input
                              id={`workspace-slug-${tenant.id}`}
                              name="slug"
                              defaultValue={tenant.slug}
                              required
                              className="input"
                            />
                          </div>
                          <div>
                            <label className="label" htmlFor={`workspace-kind-${tenant.id}`}>
                              Type
                            </label>
                            <select
                              id={`workspace-kind-${tenant.id}`}
                              name="kind"
                              defaultValue={tenant.kind}
                              className="select"
                            >
                              <option value="SCHOOL">School</option>
                              <option value="TEACHER">Solo teacher</option>
                              <option value="CRECHE">Creche</option>
                            </select>
                          </div>
                          <div>
                            <label className="label" htmlFor={`workspace-color-${tenant.id}`}>
                              Brand color
                            </label>
                            <input
                              id={`workspace-color-${tenant.id}`}
                              name="brandColor"
                              type="color"
                              defaultValue={tenant.brandColor}
                              className="input h-9 p-1"
                            />
                          </div>
                          <div>
                            <label className="label" htmlFor={`workspace-currency-${tenant.id}`}>
                              Currency
                            </label>
                            <select
                              id={`workspace-currency-${tenant.id}`}
                              name="currency"
                              defaultValue={currencyFor(tenant.currency)}
                              className="select"
                            >
                              {CURRENCIES.map((code) => (
                                <option key={code} value={code}>
                                  {code} · {CURRENCY_LABELS[code]}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div>
                          <label className="label" htmlFor={`workspace-headline-${tenant.id}`}>
                            Headline
                          </label>
                          <input
                            id={`workspace-headline-${tenant.id}`}
                            name="headline"
                            defaultValue={tenant.headline ?? ""}
                            className="input"
                          />
                        </div>
                        <WorkspaceLogoUpload
                          key={`logo-${tenant.id}-${tenant.logoUrl ?? "none"}-${tenant.logoUpdatedAt?.toISOString() ?? "v0"}`}
                          compact
                          tenant={{
                            id: tenant.id,
                            name: tenant.name,
                            logoUrl: tenant.logoUrl,
                            brandColor: tenant.brandColor,
                            updatedAt: tenant.logoUpdatedAt?.toISOString() ?? null,
                          }}
                        />
                        <SubmitButton variant="secondary" className="btn-sm" pendingText="Saving…">
                          Save workspace
                        </SubmitButton>
                      </form>

                      <form action={updateSubscriptionAction} className="space-y-3">
                        <input type="hidden" name="tenantId" value={tenant.id} />
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Subscription</p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div>
                            <label className="label" htmlFor={`sub-plan-${tenant.id}`}>
                              Plan
                            </label>
                            <select
                              id={`sub-plan-${tenant.id}`}
                              name="plan"
                              defaultValue={tenant.subscription?.plan ?? defaultPlan.id}
                              className="select"
                            >
                              {plans.map((plan) => (
                                <option key={plan.id} value={plan.id}>
                                  {plan.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="label" htmlFor={`sub-status-${tenant.id}`}>
                              Status
                            </label>
                            <select
                              id={`sub-status-${tenant.id}`}
                              name="status"
                              defaultValue={tenant.subscription?.status ?? "TRIALING"}
                              className="select"
                            >
                              <option value="TRIALING">Trialing</option>
                              <option value="ACTIVE">Active</option>
                              <option value="PENDING_PAYMENT">Pending payment</option>
                              <option value="PAST_DUE">Past due</option>
                              <option value="CANCELED">Canceled</option>
                            </select>
                          </div>
                          <div>
                            <label className="label" htmlFor={`sub-seats-${tenant.id}`}>
                              Seats
                            </label>
                            <input
                              id={`sub-seats-${tenant.id}`}
                              name="seats"
                              type="number"
                              min={1}
                              max={1000000}
                              defaultValue={tenant.subscription?.seats ?? plan.seats ?? 100}
                              className="input"
                            />
                          </div>
                          <div>
                            <label className="label" htmlFor={`sub-renews-${tenant.id}`}>
                              Renews on
                            </label>
                            <input
                              id={`sub-renews-${tenant.id}`}
                              name="renewsOn"
                              type="date"
                              defaultValue={
                                tenant.subscription?.currentPeriodEnd
                                  ? tenant.subscription.currentPeriodEnd.toISOString().slice(0, 10)
                                  : ""
                              }
                              className="input"
                            />
                          </div>
                          <div>
                            <label className="label" htmlFor={`sub-interval-${tenant.id}`}>
                              Billing interval
                            </label>
                            <select
                              id={`sub-interval-${tenant.id}`}
                              name="billingInterval"
                              defaultValue={
                                isBillingInterval(tenant.subscription?.billingInterval)
                                  ? tenant.subscription!.billingInterval
                                  : plan.billingInterval
                              }
                              className="select"
                            >
                              {BILLING_INTERVALS.map((interval) => (
                                <option key={interval} value={interval}>
                                  {BILLING_INTERVAL_LABELS[interval]}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="label" htmlFor={`sub-gateway-${tenant.id}`}>
                              Payment gateway
                            </label>
                            <select
                              id={`sub-gateway-${tenant.id}`}
                              name="paymentGateway"
                              defaultValue={tenant.subscription?.paymentGateway ?? ""}
                              className="select"
                            >
                              <option value="">Not set</option>
                              {PAYMENT_GATEWAYS.map((gateway) => (
                                <option key={gateway} value={gateway}>
                                  {PAYMENT_GATEWAY_LABELS[gateway]}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <label className="flex items-center gap-2 text-[11px] text-slate-600">
                          <input
                            type="checkbox"
                            name="cancelAtPeriodEnd"
                            defaultChecked={tenant.subscription?.cancelAtPeriodEnd ?? false}
                            className="size-3.5 rounded border-slate-300"
                          />
                          Cancel at period end
                        </label>
                        <SubmitButton variant="secondary" className="btn-sm" pendingText="Saving…">
                          Save subscription
                        </SubmitButton>
                      </form>
                    </div>
                  </details>
                </div>
              );
            })}
          </div>
        </section>
    </div>
  );
}
