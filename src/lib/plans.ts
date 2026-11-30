import { slugify } from "@/lib/utils";

/** Plan keys are DB-backed catalogue keys. STARTER is the protected fallback. */
export type PlanId = string;
export const DEFAULT_PLAN_ID = "STARTER";

export const CURRENCIES = ["ZAR", "USD", "EUR", "GBP"] as const;
export type Currency = (typeof CURRENCIES)[number];
export const DEFAULT_CURRENCY: Currency = "ZAR";

export const BILLING_INTERVALS = ["MONTHLY", "QUARTERLY", "ANNUAL"] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

export const BILLING_INTERVAL_LABELS: Record<BillingInterval, string> = {
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  ANNUAL: "Annual",
};

export const BILLING_INTERVAL_MONTHS: Record<BillingInterval, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  ANNUAL: 12,
};

export function isBillingInterval(value: unknown): value is BillingInterval {
  return typeof value === "string" && (BILLING_INTERVALS as readonly string[]).includes(value);
}

export function addBillingInterval(date: Date, interval: BillingInterval) {
  const next = new Date(date);
  next.setMonth(next.getMonth() + BILLING_INTERVAL_MONTHS[interval]);
  return next;
}

export const PAYMENT_GATEWAYS = ["BANK", "PAYPAL", "YOCO"] as const;
export type PaymentGateway = (typeof PAYMENT_GATEWAYS)[number];

export const PAYMENT_GATEWAY_LABELS: Record<PaymentGateway, string> = {
  BANK: "Bank transfer",
  PAYPAL: "PayPal",
  YOCO: "Yoco",
};

export function isPaymentGateway(value: unknown): value is PaymentGateway {
  return typeof value === "string" && (PAYMENT_GATEWAYS as readonly string[]).includes(value);
}

export function gatewayLabel(value: string | null | undefined) {
  return value && isPaymentGateway(value) ? PAYMENT_GATEWAY_LABELS[value] : value ?? "Not set";
}

export const CURRENCY_LABELS: Record<Currency, string> = {
  ZAR: "South African Rand",
  USD: "US Dollar",
  EUR: "Euro",
  GBP: "British Pound",
};

export function currencyFor(value: string | null | undefined): Currency {
  return CURRENCIES.includes(value as Currency) ? (value as Currency) : DEFAULT_CURRENCY;
}

export type PlanPrices = Partial<Record<Currency, number>>;

export type Plan = {
  id: string;
  name: string;
  /** Fallback monthly price, used when a currency has no explicit override. */
  price: number;
  prices?: PlanPrices;
  billingInterval: BillingInterval;
  tagline: string;
  seats: number | null;
  courses: number | null;
  storageMb: number;
  customBranding: boolean;
  api: boolean;
  sso: boolean;
  features: string[];
  isActive: boolean;
  isFeatured: boolean;
  isDefault: boolean;
  sortOrder: number;
};

/** Legacy stored edits, merged into the built-in defaults when seeding the DB catalogue. */
export type PlanOverride = Partial<Omit<Plan, "id" | "isDefault" | "sortOrder">>;
export type PlanOverrides = Record<string, PlanOverride>;

export const PLANS: Record<string, Plan> = {
  STARTER: {
    id: "STARTER",
    name: "Starter",
    price: 19,
    billingInterval: "MONTHLY",
    tagline: "For a single teacher building a paid classroom.",
    seats: 100,
    courses: 10,
    storageMb: 2_048,
    customBranding: false,
    api: false,
    sso: false,
    features: [
      "Up to 100 learners",
      "10 courses",
      "All 9 question types + math editor",
      "Auto-grading & gradebook",
      "Document, video & PDF lessons",
      "Email support",
    ],
    isActive: true,
    isFeatured: false,
    isDefault: true,
    sortOrder: 0,
  },
  GROWTH: {
    id: "GROWTH",
    name: "Growth",
    price: 49,
    billingInterval: "MONTHLY",
    tagline: "For departments and small schools.",
    seats: 400,
    courses: 50,
    storageMb: 10_240,
    customBranding: true,
    api: false,
    sso: false,
    features: [
      "Up to 400 learners",
      "50 courses",
      "Custom branding & logo",
      "Case-study & rubric grading",
      "CSV gradebook export",
      "Priority support",
    ],
    isActive: true,
    isFeatured: true,
    isDefault: false,
    sortOrder: 1,
  },
  SCALE: {
    id: "SCALE",
    name: "Scale",
    price: 99,
    billingInterval: "MONTHLY",
    tagline: "For multi-campus schools and tutoring groups.",
    seats: null,
    courses: null,
    storageMb: 51_200,
    customBranding: true,
    api: true,
    sso: true,
    features: [
      "Unlimited learners & courses",
      "Custom branding + own domain",
      "SSO / SAML (roadmap wired)",
      "API access & webhooks",
      "Audit log retention",
      "Dedicated onboarding",
    ],
    isActive: true,
    isFeatured: false,
    isDefault: false,
    sortOrder: 2,
  },
};

export const PLAN_LIST = Object.values(PLANS);

export function planFor(plan: string): Plan {
  return PLANS[plan] ?? PLANS[DEFAULT_PLAN_ID];
}

/** Merge legacy stored overrides over the built-in plan defaults. */
export function applyPlanOverrides(overrides: PlanOverrides): Record<string, Plan> {
  const catalog: Record<string, Plan> = {};
  for (const [id, base] of Object.entries(PLANS)) {
    catalog[id] = {
      ...base,
      ...(overrides[id] ?? {}),
      id,
      isActive: true,
      isDefault: id === DEFAULT_PLAN_ID,
    };
  }
  return catalog;
}

export function priceFor(plan: Plan, currency: Currency): number {
  const override = plan.prices?.[currency];
  if (typeof override === "number" && Number.isFinite(override)) return override;
  return plan.price;
}

/** Price charged for one recurrence period. Intervals multiply the monthly catalogue price. */
export function priceForInterval(
  plan: Plan,
  currency: Currency,
  interval: BillingInterval = plan.billingInterval
): number {
  return Math.round(priceFor(plan, currency) * BILLING_INTERVAL_MONTHS[interval] * 100) / 100;
}

export const TRIAL_DAYS = 14;

export function trialDaysLeft(endsAt: Date | null | undefined) {
  if (!endsAt) return 0;
  return Math.max(0, Math.ceil((endsAt.getTime() - Date.now()) / 86_400_000));
}

export function limitLabel(limit: number | null) {
  return limit === null ? "Unlimited" : String(limit);
}

/** Build a stable uppercase catalogue key from an admin-supplied name. */
export function planKeyFromName(value: string) {
  return slugify(value).toUpperCase().slice(0, 40) || "PLAN";
}

export function isValidPlanKey(value: string) {
  return /^[A-Z0-9][A-Z0-9-]{0,39}$/.test(value);
}
