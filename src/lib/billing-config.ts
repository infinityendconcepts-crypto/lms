import "server-only";

import { z } from "zod";
import { db } from "@/lib/db";
import { decryptSecret, encryptSecret, secretHint } from "@/lib/ai/crypto";
import {
  BILLING_INTERVALS,
  PAYMENT_GATEWAYS,
  type BillingInterval,
  type PaymentGateway,
} from "@/lib/plans";

export const PAYMENT_GATEWAYS_SETTING_KEY = "payment_gateways";
export const BILLING_SETTINGS_KEY = "billing_settings";

export type GatewaySetting = {
  enabled: boolean;
  label: string;
  instructions: string;
  account: string;
  checkoutUrl: string;
  publicKey: string;
  sandbox: boolean;
  secretEnc: string | null;
  secretHint: string | null;
};

export type GatewaySettings = Record<PaymentGateway, GatewaySetting>;

export type PublicGatewaySetting = Omit<GatewaySetting, "secretEnc"> & { hasSecret: boolean };
export type PublicGatewaySettings = Record<PaymentGateway, PublicGatewaySetting>;

export type BillingSettings = {
  trialDays: number;
  invoiceDueDays: number;
  defaultInterval: BillingInterval;
  allowIntervalSelection: boolean;
};

const GatewaySettingSchema = z.object({
  enabled: z.boolean(),
  label: z.string().min(1).max(60),
  instructions: z.string().max(1_000),
  account: z.string().max(500),
  checkoutUrl: z.string().max(1_000),
  publicKey: z.string().max(500),
  sandbox: z.boolean(),
  secretEnc: z.string().nullable(),
  secretHint: z.string().max(40).nullable(),
});

const GatewaySettingsSchema = z.object({
  BANK: GatewaySettingSchema,
  PAYPAL: GatewaySettingSchema,
  YOCO: GatewaySettingSchema,
});

const BillingSettingsSchema = z.object({
  trialDays: z.number().int().min(1).max(365),
  invoiceDueDays: z.number().int().min(1).max(90),
  defaultInterval: z.enum(BILLING_INTERVALS),
  allowIntervalSelection: z.boolean(),
});

export const DEFAULT_BILLING_SETTINGS: BillingSettings = {
  trialDays: 14,
  invoiceDueDays: 7,
  defaultInterval: "MONTHLY",
  allowIntervalSelection: true,
};

function defaultGateway(
  id: PaymentGateway,
  label: string,
  instructions: string,
  enabled = false
): GatewaySetting {
  return {
    enabled,
    label,
    instructions,
    account: "",
    checkoutUrl: "",
    publicKey: "",
    sandbox: false,
    secretEnc: null,
    secretHint: null,
  };
}

export function defaultGatewaySettings(): GatewaySettings {
  return {
    BANK: defaultGateway(
      "BANK",
      "Bank transfer",
      "Pay by EFT using the invoice number as the payment reference, then send the proof of payment to the workspace owner.",
      true
    ),
    PAYPAL: defaultGateway(
      "PAYPAL",
      "PayPal",
      "Use the PayPal payment link below, then return here. The plan activates once the platform team confirms receipt."
    ),
    YOCO: defaultGateway(
      "YOCO",
      "Yoco",
      "Use the Yoco payment link below, then return here. The plan activates once the platform team confirms receipt."
    ),
  };
}

async function readSetting<T>(key: string, schema: z.ZodType<T>, fallback: T): Promise<T> {
  const row = await db.platformSetting.findUnique({ where: { key }, select: { value: true } });
  if (!row) return fallback;
  try {
    return schema.parse(JSON.parse(row.value));
  } catch {
    return fallback;
  }
}

export async function getStoredGatewaySettings(): Promise<GatewaySettings> {
  return readSetting(
    PAYMENT_GATEWAYS_SETTING_KEY,
    GatewaySettingsSchema,
    defaultGatewaySettings()
  );
}

export async function getPublicGatewaySettings(): Promise<PublicGatewaySettings> {
  const stored = await getStoredGatewaySettings();
  const result = {} as PublicGatewaySettings;
  for (const id of PAYMENT_GATEWAYS) {
    const { secretEnc, ...rest } = stored[id];
    result[id] = { ...rest, hasSecret: Boolean(secretEnc) };
  }
  return result;
}

export async function getGatewaySecret(id: PaymentGateway): Promise<string | null> {
  const stored = await getStoredGatewaySettings();
  const encrypted = stored[id].secretEnc;
  if (!encrypted) return null;
  try {
    return decryptSecret(encrypted);
  } catch {
    return null;
  }
}

export async function getBillingSettings(): Promise<BillingSettings> {
  return readSetting(BILLING_SETTINGS_KEY, BillingSettingsSchema, DEFAULT_BILLING_SETTINGS);
}

export { encryptSecret, secretHint };
