import { Tag, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import {
  createPromoCodeAction,
  deletePromoCodeAction,
  savePlanDefinitionsAction,
  saveSystemRibbonAction,
  togglePromoCodeAction,
} from "@/lib/actions/admin";
import { Badge } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { ActionNotice } from "@/components/admin/ActionNotice";
import {
  BILLING_INTERVALS,
  BILLING_INTERVAL_LABELS,
  CURRENCIES,
} from "@/lib/plans";
import { getPlanCatalog } from "@/lib/plan-catalog";
import { getSystemRibbon } from "@/lib/system-ribbon";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Plans & promotions · Platform admin" };
export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  await requirePlatformAdmin("platform.plans.manage");
  const sp = await searchParams;
  const [planCatalog, promos, systemRibbon] = await Promise.all([
    getPlanCatalog(),
    db.promoCode.findMany({
      include: { _count: { select: { redemptions: true } } },
      orderBy: { createdAt: "desc" },
    }),
    getSystemRibbon(),
  ]);
  const plans = Object.values(planCatalog);
  return (
    <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6 lg:py-4">
        <ActionNotice saved={sp.saved} error={sp.error} />
        <section id="plans" className="mt-6 scroll-mt-24">
          <div className="mb-3">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Tag className="size-4 text-brand-500" /> Plans & promotions
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Edit the catalogue, recurrence defaults and promo codes for the whole app. Prices are
              charged once the platform team confirms payment.
            </p>
          </div>

          <div className="space-y-3">
            <details className="card overflow-hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3.5 text-xs font-bold text-slate-800 [&::-webkit-details-marker]:hidden">
                <span>Plan definitions · {plans.length} plans</span>
                <span className="text-[10px] font-normal text-slate-400">Edit names, prices and limits</span>
              </summary>
              <form action={savePlanDefinitionsAction} className="space-y-4 border-t border-slate-100 p-5">
                {plans.map((plan) => (
                  <div key={plan.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">{plan.id}</p>
                      <label className="flex items-center gap-1.5 text-[10px] text-slate-500">
                        <input
                          type="checkbox"
                          name={`${plan.id}_customBranding`}
                          defaultChecked={plan.customBranding}
                          className="size-3"
                        />
                        Branding
                      </label>
                      <label className="flex items-center gap-1.5 text-[10px] text-slate-500">
                        <input type="checkbox" name={`${plan.id}_api`} defaultChecked={plan.api} className="size-3" />
                        API
                      </label>
                      <label className="flex items-center gap-1.5 text-[10px] text-slate-500">
                        <input type="checkbox" name={`${plan.id}_sso`} defaultChecked={plan.sso} className="size-3" />
                        SSO
                      </label>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <label className="label" htmlFor={`${plan.id}_name`}>Name</label>
                        <input id={`${plan.id}_name`} name={`${plan.id}_name`} defaultValue={plan.name} className="input" />
                      </div>
                      <div>
                        <label className="label" htmlFor={`${plan.id}_price`}>Fallback price</label>
                        <input
                          id={`${plan.id}_price`}
                          name={`${plan.id}_price`}
                          type="number"
                          min={0}
                          step="0.01"
                          defaultValue={plan.price}
                          className="input"
                        />
                      </div>
                      <div>
                        <label className="label" htmlFor={`${plan.id}_billingInterval`}>
                          Billing interval
                        </label>
                        <select
                          id={`${plan.id}_billingInterval`}
                          name={`${plan.id}_billingInterval`}
                          defaultValue={plan.billingInterval}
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
                        <label className="label" htmlFor={`${plan.id}_seats`}>Learner seats</label>
                        <input
                          id={`${plan.id}_seats`}
                          name={`${plan.id}_seats`}
                          placeholder="unlimited"
                          defaultValue={plan.seats === null ? "unlimited" : plan.seats}
                          className="input"
                        />
                      </div>
                      <div>
                        <label className="label" htmlFor={`${plan.id}_courses`}>Courses</label>
                        <input
                          id={`${plan.id}_courses`}
                          name={`${plan.id}_courses`}
                          placeholder="unlimited"
                          defaultValue={plan.courses === null ? "unlimited" : plan.courses}
                          className="input"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="label" htmlFor={`${plan.id}_tagline`}>Tagline</label>
                        <input
                          id={`${plan.id}_tagline`}
                          name={`${plan.id}_tagline`}
                          defaultValue={plan.tagline}
                          className="input"
                        />
                      </div>
                      <div>
                        <label className="label" htmlFor={`${plan.id}_storageMb`}>Storage (MB)</label>
                        <input
                          id={`${plan.id}_storageMb`}
                          name={`${plan.id}_storageMb`}
                          type="number"
                          min={1}
                          defaultValue={plan.storageMb}
                          className="input"
                        />
                      </div>
                      <div>
                        <label className="label">Per-currency prices</label>
                        <div className="grid grid-cols-4 gap-1">
                          {CURRENCIES.map((code) => (
                            <input
                              key={code}
                              name={`${plan.id}_price_${code}`}
                              type="number"
                              min={0}
                              step="0.01"
                              placeholder={code}
                              defaultValue={plan.prices?.[code] ?? ""}
                              aria-label={`${plan.name} price in ${code}`}
                              className="input px-1.5 text-center text-[11px]"
                            />
                          ))}
                        </div>
                      </div>
                      <div className="sm:col-span-2 lg:col-span-4">
                        <label className="label" htmlFor={`${plan.id}_features`}>
                          Feature bullets <span className="font-normal text-slate-400">(one per line)</span>
                        </label>
                        <textarea
                          id={`${plan.id}_features`}
                          name={`${plan.id}_features`}
                          rows={3}
                          defaultValue={plan.features.join("\n")}
                          className="textarea font-sans text-[12px]"
                        />
                      </div>
                    </div>
                  </div>
                ))}
                <SubmitButton pendingText="Saving plans…">Save plan definitions</SubmitButton>
              </form>
            </details>

            <details className="card overflow-hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3.5 text-xs font-bold text-slate-800 [&::-webkit-details-marker]:hidden">
                <span>System update ribbon</span>
                <span className="text-[10px] font-normal text-slate-400">
                  {systemRibbon.enabled ? "Visible site-wide" : "Hidden"}
                </span>
              </summary>
              <div className="border-t border-slate-100 p-5">
                <form action={saveSystemRibbonAction} className="space-y-4">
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
                    <label className="label" htmlFor="ribbon-message">
                      Message
                    </label>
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
                      <label className="label" htmlFor="ribbon-tone">
                        Style
                      </label>
                      <select id="ribbon-tone" name="tone" defaultValue={systemRibbon.tone} className="select">
                        <option value="info">Info (brand)</option>
                        <option value="warning">Warning</option>
                        <option value="success">Success</option>
                      </select>
                    </div>
                    <div>
                      <label className="label" htmlFor="ribbon-link-label">
                        Link label (optional)
                      </label>
                      <input
                        id="ribbon-link-label"
                        name="linkLabel"
                        defaultValue={systemRibbon.linkLabel ?? ""}
                        placeholder="Learn more"
                        className="input"
                      />
                    </div>
                    <div>
                      <label className="label" htmlFor="ribbon-link-href">
                        Link URL (optional)
                      </label>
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
            </details>

            <details className="card overflow-hidden" open={promos.length === 0}>
              <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3.5 text-xs font-bold text-slate-800 [&::-webkit-details-marker]:hidden">
                <span>Promo codes · {promos.length} total</span>
                <span className="text-[10px] font-normal text-slate-400">Discounts, trials and seat boosts</span>
              </summary>
              <div className="border-t border-slate-100 p-5">
                <form action={createPromoCodeAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="label" htmlFor="promo-code">Code</label>
                    <input id="promo-code" name="code" required placeholder="WELCOME20" className="input uppercase" />
                  </div>
                  <div>
                    <label className="label" htmlFor="promo-plan">Plan</label>
                    <select id="promo-plan" name="planId" className="select">
                      <option value="">All plans</option>
                      {plans.map((plan) => (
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
                              <span className="font-mono text-xs font-bold text-slate-800">{promo.code}</span>
                              {!promo.active && <Badge tone="slate">Paused</Badge>}
                            </td>
                            <td className="text-[11px] text-slate-600">
                              {promo.planId ? promo.planId.toLowerCase() : "All plans"}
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
                                  <input type="hidden" name="promoId" value={promo.id} />
                                  <SubmitButton variant="ghost" className="btn-sm" pendingText="…">
                                    {promo.active ? "Pause" : "Activate"}
                                  </SubmitButton>
                                </form>
                                <form action={deletePromoCodeAction}>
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
            </details>
          </div>
        </section>
    </div>
  );
}
