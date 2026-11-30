import {
  BILLING_INTERVALS,
  BILLING_INTERVAL_LABELS,
  CURRENCIES,
  type Plan,
} from "@/lib/plans";

export function PlanFormContents({ plan, idPrefix }: { plan?: Plan; idPrefix: string }) {
  const field = (name: string) => `${idPrefix}-${name}`;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2">
          <label className="label" htmlFor={field("name")}>Plan name</label>
          <input
            id={field("name")}
            name="name"
            required
            maxLength={60}
            defaultValue={plan?.name ?? ""}
            placeholder="Premium"
            className="input"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor={field("tagline")}>Tagline</label>
          <input
            id={field("tagline")}
            name="tagline"
            required
            maxLength={240}
            defaultValue={plan?.tagline ?? ""}
            placeholder="Who this plan is for"
            className="input"
          />
        </div>
        <div>
          <label className="label" htmlFor={field("price")}>Fallback monthly price</label>
          <input
            id={field("price")}
            name="price"
            type="number"
            min={0}
            max={1_000_000}
            step="0.01"
            required
            defaultValue={plan?.price ?? 0}
            className="input"
          />
        </div>
        <div>
          <label className="label" htmlFor={field("billingInterval")}>Default interval</label>
          <select
            id={field("billingInterval")}
            name="billingInterval"
            defaultValue={plan?.billingInterval ?? "MONTHLY"}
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
          <label className="label" htmlFor={field("seats")}>Learner seats</label>
          <input
            id={field("seats")}
            name="seats"
            placeholder="unlimited"
            defaultValue={plan?.seats === null || plan === undefined ? "unlimited" : plan.seats}
            className="input"
          />
        </div>
        <div>
          <label className="label" htmlFor={field("courses")}>Courses</label>
          <input
            id={field("courses")}
            name="courses"
            placeholder="unlimited"
            defaultValue={plan?.courses === null || plan === undefined ? "unlimited" : plan.courses}
            className="input"
          />
        </div>
        <div>
          <label className="label" htmlFor={field("storageMb")}>Storage (MB)</label>
          <input
            id={field("storageMb")}
            name="storageMb"
            type="number"
            min={1}
            max={10_000_000}
            required
            defaultValue={plan?.storageMb ?? 2048}
            className="input"
          />
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <label className="label" htmlFor={field("perCurrency")}>
            Per-currency monthly prices
          </label>
          <div id={field("perCurrency")} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {CURRENCIES.map((code) => (
              <input
                key={code}
                name={`price_${code}`}
                type="number"
                min={0}
                max={1_000_000}
                step="0.01"
                placeholder={code}
                defaultValue={plan?.prices?.[code] ?? ""}
                aria-label={`${plan?.name ?? "Plan"} price in ${code}`}
                className="input text-sm"
              />
            ))}
          </div>
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <label className="label" htmlFor={field("features")}>
            Feature bullets <span className="font-normal text-slate-400">(one per line)</span>
          </label>
          <textarea
            id={field("features")}
            name="features"
            rows={3}
            required
            defaultValue={plan?.features.join("\n") ?? ""}
            className="textarea font-sans text-[12px]"
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-100 pt-3 text-[11px] text-slate-600">
        <label className="flex items-center gap-1.5">
          <input
            name="isActive"
            type="checkbox"
            defaultChecked={plan?.isActive ?? true}
            className="size-3.5 accent-brand-600"
          />
          Visible to workspaces
        </label>
        <label className="flex items-center gap-1.5">
          <input
            name="isFeatured"
            type="checkbox"
            defaultChecked={plan?.isFeatured ?? false}
            className="size-3.5 accent-brand-600"
          />
          Featured / most popular
        </label>
        <label className="flex items-center gap-1.5">
          <input
            name="customBranding"
            type="checkbox"
            defaultChecked={plan?.customBranding ?? false}
            className="size-3.5 accent-brand-600"
          />
          Custom branding
        </label>
        <label className="flex items-center gap-1.5">
          <input
            name="api"
            type="checkbox"
            defaultChecked={plan?.api ?? false}
            className="size-3.5 accent-brand-600"
          />
          API access
        </label>
        <label className="flex items-center gap-1.5">
          <input
            name="sso"
            type="checkbox"
            defaultChecked={plan?.sso ?? false}
            className="size-3.5 accent-brand-600"
          />
          SSO
        </label>
      </div>
    </>
  );
}
