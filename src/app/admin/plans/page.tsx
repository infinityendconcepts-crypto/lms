import { Megaphone, Sparkles, Tag, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import {
  createPromoCodeAction,
  deletePlanAction,
  deletePromoCodeAction,
  savePlanDefinitionAction,
  saveSystemRibbonAction,
  togglePromoCodeAction,
} from "@/lib/actions/admin";
import { Badge, PanelHeader, Stat, Tabs } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { ActionNotice } from "@/components/admin/ActionNotice";
import { AddPlanDialog } from "@/components/admin/AddPlanDialog";
import { PlanFormContents } from "@/components/admin/PlanFormFields";
import { BILLING_INTERVAL_LABELS, priceForInterval } from "@/lib/plans";
import { getDefaultPlan, getPlanCatalog } from "@/lib/plan-catalog";
import { getSystemRibbon } from "@/lib/system-ribbon";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { formatDate, formatMoney } from "@/lib/utils";

export const metadata = { title: "Plans & promotions · Platform admin" };
export const dynamic = "force-dynamic";

const TABS = ["plans", "promotions", "ribbon"] as const;
type Tab = (typeof TABS)[number];

type Notice = { saved?: string; error?: string };

function tabHref(tab: Tab, notice: Notice) {
  const params = new URLSearchParams({ tab });
  if (notice.saved) params.set("saved", notice.saved);
  if (notice.error) params.set("error", notice.error);
  return `/admin/plans?${params.toString()}`;
}

function TabInput({ tab }: { tab: Tab }) {
  return <input type="hidden" name="tab" value={tab} />;
}

function storageLabel(mb: number) {
  return mb >= 1024 ? `${Math.round((mb / 1024) * 10) / 10} GB` : `${mb} MB`;
}


export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; tab?: string }>;
}) {
  await requirePlatformAdmin("platform.plans.manage");
  const sp = await searchParams;
  const notice: Notice = { saved: sp.saved, error: sp.error };
  const requestedTab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : null;
  const tab = requestedTab ?? "plans";

  const [planCatalog, defaultPlan, promos, systemRibbon, subscriptions] = await Promise.all([
    getPlanCatalog(),
    getDefaultPlan(),
    db.promoCode.findMany({
      include: { _count: { select: { redemptions: true } } },
      orderBy: { createdAt: "desc" },
    }),
    getSystemRibbon(),
    db.subscription.findMany({ select: { plan: true } }),
  ]);
  const plans = Object.values(planCatalog);
  const activePlans = plans.filter((plan) => plan.isActive);
  const featuredPlan = plans.find((plan) => plan.isFeatured);
  const subscribers = subscriptions.reduce<Record<string, number>>((counts, subscription) => {
    counts[subscription.plan] = (counts[subscription.plan] ?? 0) + 1;
    return counts;
  }, {});

  const tabs = [
    { href: tabHref("plans", notice), label: "Plan catalogue", count: plans.length },
    { href: tabHref("promotions", notice), label: "Promo codes", count: promos.length },
    { href: tabHref("ribbon", notice), label: "System ribbon" },
  ];

  const ribbonTone =
    systemRibbon.tone === "warning"
      ? "border-amber-200 bg-amber-50 text-amber-800"
      : systemRibbon.tone === "success"
        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
        : "border-brand-200 bg-brand-50 text-brand-800";

  return (
    <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6 lg:py-4">
      <ActionNotice saved={sp.saved} error={sp.error} />

      <div className="mt-6 mb-4">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Tag className="size-4 text-brand-500" /> Plans & promotions
        </h2>
        <p className="mt-0.5 text-[11px] text-slate-400">
          This catalogue is the single source for signup, workspace billing and platform workspace
          management. Prices are charged once the platform team confirms payment.
        </p>
      </div>

      <Tabs items={tabs} current={tabHref(tab, notice)} />

      {tab === "plans" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat
              label="Plans"
              value={plans.length}
              hint={`${activePlans.length} visible to workspaces`}
              icon={<Tag className="size-4" />}
            />
            <Stat
              label="Featured plan"
              value={featuredPlan?.name ?? "None"}
              hint="Shown as most popular"
              icon={<Sparkles className="size-4" />}
            />
            <Stat
              label="Assigned workspaces"
              value={subscriptions.length}
              hint="Across the catalogue"
              icon={<Megaphone className="size-4" />}
            />
          </div>

          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="flex items-start gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white">
                  <Tag className="size-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">Plan catalogue</h3>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Edit limits, pricing and visibility. Expand a plan to change its details.
                  </p>
                </div>
              </div>
              <AddPlanDialog />
            </div>
            <div className="space-y-3 p-4">
                {plans.map((plan) => (
                  <details
                    key={plan.id}
                    className="overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-brand-200"
                  >
                    <summary className="cursor-pointer list-none p-4 [&::-webkit-details-marker]:hidden">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">{plan.name}</span>
                            <span className="font-mono text-[10px] uppercase text-slate-400">
                              {plan.id}
                            </span>
                            <Badge tone={plan.isActive ? "green" : "slate"}>
                              {plan.isActive ? "Visible" : "Hidden"}
                            </Badge>
                            {plan.isFeatured && (
                              <Badge tone="brand">
                                <Sparkles className="mr-1 size-3" /> Featured
                              </Badge>
                            )}
                            {plan.isDefault && <Badge tone="amber">Default</Badge>}
                          </div>
                          <p className="mt-1 text-xs leading-5 text-slate-500">{plan.tagline}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-slate-900">
                            {formatMoney(
                              priceForInterval(plan, "ZAR", plan.billingInterval),
                              "ZAR",
                              { decimals: 0 }
                            )}
                            <span className="ml-0.5 text-[10px] font-normal text-slate-400">
                              /{BILLING_INTERVAL_LABELS[plan.billingInterval].toLowerCase()}
                            </span>
                          </p>
                          <p className="mt-0.5 text-[10px] text-slate-400">
                            {subscribers[plan.id] ?? 0} workspace
                            {(subscribers[plan.id] ?? 0) === 1 ? "" : "s"}
                          </p>
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-[10px] text-slate-500">
                        <span className="rounded-md bg-slate-50 px-2 py-1">
                          {plan.seats ?? "∞"} seats
                        </span>
                        <span className="rounded-md bg-slate-50 px-2 py-1">
                          {plan.courses ?? "∞"} courses
                        </span>
                        <span className="rounded-md bg-slate-50 px-2 py-1">
                          {storageLabel(plan.storageMb)}
                        </span>
                        <span className="ml-auto font-semibold text-brand-600">Edit plan ▾</span>
                      </div>
                    </summary>
                    <div className="border-t border-slate-200 bg-slate-50/70 p-4">
                      <form action={savePlanDefinitionAction} className="space-y-4">
                        <TabInput tab="plans" />
                        <input type="hidden" name="key" value={plan.id} />
                        <PlanFormContents plan={plan} idPrefix={`edit-${plan.id}`} />
                        <SubmitButton variant="secondary" pendingText="Saving plan…">
                          Save {plan.name}
                        </SubmitButton>
                      </form>
                      {plan.isDefault ? (
                        <p className="mt-4 border-t border-slate-200 pt-3 text-[10px] text-slate-400">
                          The default Starter plan is protected from deletion.
                        </p>
                      ) : (
                        <form
                          action={deletePlanAction}
                          className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3"
                        >
                          <TabInput tab="plans" />
                          <input type="hidden" name="key" value={plan.id} />
                          <p className="text-[10px] leading-4 text-slate-500">
                            Deleting moves its workspaces to {defaultPlan.name}. Payment history is
                            kept.
                          </p>
                          <SubmitButton
                            variant="danger"
                            className="btn-sm"
                            pendingText="Deleting…"
                            confirm={`Delete the ${plan.name} plan? Workspaces using it will move to ${defaultPlan.name}.`}
                          >
                            <Trash2 className="size-3.5" /> Delete plan
                          </SubmitButton>
                        </form>
                      )}
                    </div>
                  </details>
                ))}
              </div>
            </div>
          </div>
      )}

      {tab === "promotions" && (
        <div className="card overflow-hidden">
          <PanelHeader
            icon={<Megaphone className="size-4" />}
            title="Promo codes"
            description="Discounts, trial extensions and seat boosts applied at signup."
          />
          <div className="p-4">
            <form action={createPromoCodeAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <TabInput tab="promotions" />
              <div>
                <label className="label" htmlFor="promo-code">Code</label>
                <input id="promo-code" name="code" required placeholder="WELCOME20" className="input uppercase" />
              </div>
              <div>
                <label className="label" htmlFor="promo-plan">Plan</label>
                <select id="promo-plan" name="planId" className="select">
                  <option value="">All plans</option>
                  {activePlans.map((plan) => (
                    <option key={plan.id} value={plan.id}>{plan.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="promo-kind">Discount type</label>
                <select id="promo-kind" name="kind" className="select">
                  <option value="PERCENT">Percent off (%)</option>
                  <option value="FIXED">Fixed amount off</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="promo-value">Discount value</label>
                <input id="promo-value" name="value" type="number" min={0.01} step="0.01" required className="input" />
              </div>
              <div>
                <label className="label" htmlFor="promo-trial">Extra trial days</label>
                <input id="promo-trial" name="trialDays" type="number" min={0} max={365} placeholder="0" className="input" />
              </div>
              <div>
                <label className="label" htmlFor="promo-seats">Extra seats</label>
                <input id="promo-seats" name="seatBoost" type="number" min={0} placeholder="0" className="input" />
              </div>
              <div>
                <label className="label" htmlFor="promo-max">Max redemptions</label>
                <input id="promo-max" name="maxRedemptions" type="number" min={0} placeholder="Unlimited" className="input" />
              </div>
              <div>
                <label className="label" htmlFor="promo-expiry">Expires on</label>
                <input id="promo-expiry" name="expiresAt" type="date" className="input" />
              </div>
              <label className="flex items-center gap-2 self-end pb-2 text-[11px] text-slate-600">
                <input name="active" type="checkbox" defaultChecked className="size-3.5" /> Active
              </label>
              <div className="sm:col-span-2 lg:col-span-3 lg:justify-self-end">
                <SubmitButton className="w-full" pendingText="Creating…">
                  <Tag className="size-3.5" /> Create promo code
                </SubmitButton>
              </div>
            </form>

            <div className="table-wrap mt-5">
              <table className="table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Applies to</th>
                    <th>Discount</th>
                    <th>Extras</th>
                    <th>Redeemed</th>
                    <th>Expires</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {promos.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-xs text-slate-400">
                        No promo codes yet.
                      </td>
                    </tr>
                  ) : (
                    promos.map((promo) => (
                      <tr key={promo.id}>
                        <td>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-slate-800">
                              {promo.code}
                            </span>
                            <Badge tone={promo.active ? "green" : "slate"}>
                              {promo.active ? "Active" : "Paused"}
                            </Badge>
                          </div>
                        </td>
                        <td className="text-[11px] text-slate-600">
                          {promo.planId
                            ? (planCatalog[promo.planId]?.name ?? "Removed plan")
                            : "All plans"}
                        </td>
                        <td className="text-[11px] text-slate-600">
                          {promo.kind === "PERCENT" ? `${promo.value}% off` : `${promo.value} off`}
                        </td>
                        <td className="text-[11px] text-slate-600">
                          {[
                            promo.trialDays ? `+${promo.trialDays}d trial` : null,
                            promo.seatBoost ? `+${promo.seatBoost} seats` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "—"}
                        </td>
                        <td className="text-[11px] text-slate-600">
                          {promo._count.redemptions}
                          {promo.maxRedemptions !== null ? ` / ${promo.maxRedemptions}` : ""}
                        </td>
                        <td className="text-[11px] text-slate-500">
                          {promo.expiresAt ? formatDate(promo.expiresAt) : "Never"}
                        </td>
                        <td className="text-right">
                          <div className="flex justify-end gap-1">
                            <form action={togglePromoCodeAction}>
                              <TabInput tab="promotions" />
                              <input type="hidden" name="promoId" value={promo.id} />
                              <SubmitButton variant="ghost" className="btn-sm" pendingText="…">
                                {promo.active ? "Pause" : "Activate"}
                              </SubmitButton>
                            </form>
                            <form action={deletePromoCodeAction}>
                              <TabInput tab="promotions" />
                              <input type="hidden" name="promoId" value={promo.id} />
                              <SubmitButton
                                variant="ghost"
                                className="btn-sm text-rose-600"
                                confirm={`Delete promo ${promo.code}?`}
                                pendingText="…"
                              >
                                <Trash2 className="size-3.5" />
                              </SubmitButton>
                            </form>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "ribbon" && (
        <div className="card overflow-hidden">
          <PanelHeader
            icon={<Megaphone className="size-4" />}
            title="System update ribbon"
            description="Announce maintenance or important updates across the app and marketing site."
          />
          <div className="space-y-4 p-4">
            {systemRibbon.enabled && systemRibbon.message && (
              <div className={`rounded-lg border px-3 py-2 text-xs font-medium ${ribbonTone}`}>
                Preview: {systemRibbon.message}
                {systemRibbon.linkLabel ? ` — ${systemRibbon.linkLabel}` : ""}
              </div>
            )}
            <form action={saveSystemRibbonAction} className="space-y-4">
              <TabInput tab="ribbon" />
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  name="enabled"
                  defaultChecked={systemRibbon.enabled}
                  className="size-4 rounded border-slate-300"
                />
                Show ribbon on top for system updates
              </label>
              <div>
                <label className="label" htmlFor="ribbon-message">Message</label>
                <textarea
                  id="ribbon-message"
                  name="message"
                  rows={3}
                  defaultValue={systemRibbon.message}
                  placeholder="e.g. Scheduled maintenance tonight 22:00–23:00 UTC. Some features may be briefly unavailable."
                  className="textarea"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Displayed at the top of the app when enabled. Leave empty or uncheck to hide.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="label" htmlFor="ribbon-tone">Style</label>
                  <select id="ribbon-tone" name="tone" defaultValue={systemRibbon.tone} className="select">
                    <option value="info">Info (brand)</option>
                    <option value="warning">Warning</option>
                    <option value="success">Success</option>
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="ribbon-link-label">Link label (optional)</label>
                  <input
                    id="ribbon-link-label"
                    name="linkLabel"
                    defaultValue={systemRibbon.linkLabel ?? ""}
                    placeholder="Learn more"
                    className="input"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="ribbon-link-href">Link URL (optional)</label>
                  <input
                    id="ribbon-link-href"
                    name="linkHref"
                    defaultValue={systemRibbon.linkHref ?? ""}
                    placeholder="/dashboard/notifications or https://…"
                    className="input"
                  />
                </div>
              </div>
              <SubmitButton pendingText="Saving ribbon…">Save system ribbon</SubmitButton>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
