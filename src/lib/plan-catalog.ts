import "server-only";

import { z } from "zod";
import type { Plan as PlanRow } from "@prisma/client";
import { db } from "@/lib/db";
import {
  BILLING_INTERVALS,
  CURRENCIES,
  DEFAULT_PLAN_ID,
  PLANS,
  applyPlanOverrides,
  isBillingInterval,
  type BillingInterval,
  type Currency,
  type Plan,
  type PlanOverrides,
  type PlanPrices,
} from "@/lib/plans";

export const PLAN_SETTING_KEY = "plan_overrides";

const PlanOverrideSchema = z.object({
  name: z.string().min(1).max(60).optional(),
  price: z.number().min(0).max(1_000_000).optional(),
  prices: z.record(z.string(), z.number().min(0).max(1_000_000)).optional(),
  billingInterval: z.enum(BILLING_INTERVALS).optional(),
  tagline: z.string().max(240).optional(),
  seats: z.number().int().min(1).max(10_000_000).nullable().optional(),
  courses: z.number().int().min(1).max(10_000_000).nullable().optional(),
  storageMb: z.number().int().min(1).max(10_000_000).optional(),
  customBranding: z.boolean().optional(),
  api: z.boolean().optional(),
  sso: z.boolean().optional(),
  features: z.array(z.string().min(1).max(160)).max(12).optional(),
});

const PlanOverridesSchema = z.record(z.string(), PlanOverrideSchema);

/** Stored legacy edits, validated on read so a bad row can never break billing. */
export async function getPlanOverrides(): Promise<PlanOverrides> {
  const row = await db.platformSetting.findUnique({ where: { key: PLAN_SETTING_KEY } });
  if (!row) return {};
  try {
    const parsed = PlanOverridesSchema.parse(JSON.parse(row.value));
    const clean: PlanOverrides = {};
    for (const [id, value] of Object.entries(parsed)) {
      const prices: PlanPrices = {};
      for (const [code, amount] of Object.entries(value.prices ?? {})) {
        if ((CURRENCIES as readonly string[]).includes(code)) prices[code as Currency] = amount;
      }
      clean[id] = { ...value, prices };
    }
    return clean;
  } catch {
    return {};
  }
}

function parsePrices(raw: string): PlanPrices {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const prices: PlanPrices = {};
    for (const [code, amount] of Object.entries(parsed)) {
      if (
        (CURRENCIES as readonly string[]).includes(code) &&
        typeof amount === "number" &&
        Number.isFinite(amount) &&
        amount >= 0
      ) {
        prices[code as Currency] = amount;
      }
    }
    return prices;
  } catch {
    return {};
  }
}

function parseFeatures(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim().slice(0, 160))
      .filter(Boolean)
      .slice(0, 12);
  } catch {
    return [];
  }
}

function rowToPlan(row: PlanRow): Plan {
  const interval: BillingInterval = isBillingInterval(row.billingInterval)
    ? row.billingInterval
    : "MONTHLY";
  return {
    id: row.key,
    name: row.name,
    price: row.price,
    prices: parsePrices(row.prices),
    billingInterval: interval,
    tagline: row.tagline,
    seats: row.seats,
    courses: row.courses,
    storageMb: row.storageMb > 0 ? row.storageMb : 2048,
    customBranding: row.customBranding,
    api: row.api,
    sso: row.sso,
    features: parseFeatures(row.features),
    isActive: row.isActive,
    isFeatured: row.isFeatured && row.isActive,
    isDefault: row.isDefault,
    sortOrder: row.sortOrder,
  };
}

let seeding: Promise<void> | null = null;

/**
 * First run backfills the dynamic catalogue from the old built-ins (including
 * any legacy `plan_overrides`). Once rows exist, the DB is the only source.
 */
export async function ensurePlanCatalog() {
  if (seeding) return seeding;
  seeding = (async () => {
    if ((await db.plan.count()) > 0) return;
    const defaults = applyPlanOverrides(await getPlanOverrides());
    await db.plan.createMany({
      data: Object.values(defaults).map((plan, index) => ({
        key: plan.id,
        name: plan.name,
        tagline: plan.tagline,
        price: plan.price,
        prices: JSON.stringify(plan.prices ?? {}),
        billingInterval: plan.billingInterval,
        seats: plan.seats,
        courses: plan.courses,
        storageMb: plan.storageMb,
        customBranding: plan.customBranding,
        api: plan.api,
        sso: plan.sso,
        features: JSON.stringify(plan.features),
        isActive: true,
        isFeatured: plan.isFeatured,
        isDefault: plan.isDefault,
        sortOrder: index,
      })),
      skipDuplicates: true,
    });
  })().catch((error) => {
    seeding = null;
    throw error;
  });
  return seeding;
}

function defaultFromCatalog(catalog: Record<string, Plan>): Plan {
  const plans = Object.values(catalog);
  return (
    catalog[DEFAULT_PLAN_ID] ??
    plans.find((plan) => plan.isDefault) ??
    plans.find((plan) => plan.isActive) ??
    plans[0] ??
    PLANS[DEFAULT_PLAN_ID]
  );
}

/** Every catalogue plan, including inactive ones, for platform administration. */
export async function getPlanCatalog(): Promise<Record<string, Plan>> {
  await ensurePlanCatalog();
  const rows = await db.plan.findMany({ orderBy: [{ sortOrder: "asc" }, { key: "asc" }] });
  if (rows.length === 0) return { [DEFAULT_PLAN_ID]: PLANS[DEFAULT_PLAN_ID] };
  const catalog: Record<string, Plan> = {};
  for (const row of rows) catalog[row.key] = rowToPlan(row);
  return catalog;
}

/** Only plans admins have made visible to workspaces. */
export async function getPlanList(): Promise<Plan[]> {
  const catalog = await getPlanCatalog();
  const active = Object.values(catalog).filter((plan) => plan.isActive);
  return active.length > 0 ? active : [defaultFromCatalog(catalog)];
}

export async function getDefaultPlan(): Promise<Plan> {
  return defaultFromCatalog(await getPlanCatalog());
}

/** Unknown keys resolve to the protected default so billing never breaks. */
export async function getPlan(plan: string): Promise<Plan> {
  const catalog = await getPlanCatalog();
  return catalog[plan] ?? defaultFromCatalog(catalog);
}

export async function planExists(plan: string, activeOnly = false): Promise<boolean> {
  const found = (await getPlanCatalog())[plan];
  return Boolean(found && (!activeOnly || found.isActive));
}
