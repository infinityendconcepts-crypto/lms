import "server-only";

import { z } from "zod";
import { db } from "@/lib/db";
import { decryptSecret, encryptSecret, secretHint } from "@/lib/ai/crypto";
import { logError } from "@/lib/log";

export const SMS_SETTINGS_KEY = "sms_settings";
export const WHATSAPP_SETTINGS_KEY = "whatsapp_settings";

export const SMS_PROVIDERS = ["TWILIO", "AFRICAS_TALKING", "CUSTOM"] as const;
export type SmsProvider = (typeof SMS_PROVIDERS)[number];

export const WHATSAPP_PROVIDERS = ["META", "TWILIO"] as const;
export type WhatsAppProvider = (typeof WHATSAPP_PROVIDERS)[number];

export const SMS_PROVIDER_LABELS: Record<SmsProvider, string> = {
  TWILIO: "Twilio",
  AFRICAS_TALKING: "Africa's Talking",
  CUSTOM: "Custom HTTP endpoint",
};

export const WHATSAPP_PROVIDER_LABELS: Record<WhatsAppProvider, string> = {
  META: "Meta WhatsApp Cloud API",
  TWILIO: "Twilio WhatsApp",
};

export function isSmsProvider(value: unknown): value is SmsProvider {
  return typeof value === "string" && (SMS_PROVIDERS as readonly string[]).includes(value);
}

export function isWhatsAppProvider(value: unknown): value is WhatsAppProvider {
  return typeof value === "string" && (WHATSAPP_PROVIDERS as readonly string[]).includes(value);
}

export type SmsSettings = {
  enabled: boolean;
  provider: SmsProvider;
  sender: string;
  accountSid: string;
  username: string;
  endpoint: string;
  apiKeyEnc: string | null;
  apiKeyHint: string | null;
};

export type SmsConfig = {
  provider: SmsProvider;
  sender: string;
  accountSid?: string;
  username?: string;
  endpoint?: string;
  apiKey?: string;
};

export type WhatsAppSettings = {
  enabled: boolean;
  provider: WhatsAppProvider;
  accountSid: string;
  phoneNumberId: string;
  businessAccountId: string;
  sender: string;
  accessTokenEnc: string | null;
  accessTokenHint: string | null;
};

export type WhatsAppConfig = {
  provider: WhatsAppProvider;
  accountSid?: string;
  phoneNumberId?: string;
  businessAccountId?: string;
  sender?: string;
  accessToken?: string;
};

const SmsSchema = z.object({
  enabled: z.boolean(),
  provider: z.enum(SMS_PROVIDERS),
  sender: z.string(),
  accountSid: z.string(),
  username: z.string(),
  endpoint: z.string(),
  apiKeyEnc: z.string().nullable(),
  apiKeyHint: z.string().nullable(),
});

const WhatsAppSchema = z.object({
  enabled: z.boolean(),
  provider: z.enum(WHATSAPP_PROVIDERS),
  accountSid: z.string(),
  phoneNumberId: z.string(),
  businessAccountId: z.string(),
  sender: z.string(),
  accessTokenEnc: z.string().nullable(),
  accessTokenHint: z.string().nullable(),
});

export const DEFAULT_SMS_SETTINGS: SmsSettings = {
  enabled: false,
  provider: "TWILIO",
  sender: "",
  accountSid: "",
  username: "",
  endpoint: "",
  apiKeyEnc: null,
  apiKeyHint: null,
};

export const DEFAULT_WHATSAPP_SETTINGS: WhatsAppSettings = {
  enabled: false,
  provider: "META",
  accountSid: "",
  phoneNumberId: "",
  businessAccountId: "",
  sender: "",
  accessTokenEnc: null,
  accessTokenHint: null,
};

export async function getStoredSmsSettings(): Promise<SmsSettings> {
  const row = await db.platformSetting.findUnique({
    where: { key: SMS_SETTINGS_KEY },
    select: { value: true },
  });
  if (!row) return DEFAULT_SMS_SETTINGS;
  try {
    return SmsSchema.parse({ ...DEFAULT_SMS_SETTINGS, ...JSON.parse(row.value) });
  } catch {
    return DEFAULT_SMS_SETTINGS;
  }
}

export async function getStoredWhatsAppSettings(): Promise<WhatsAppSettings> {
  const row = await db.platformSetting.findUnique({
    where: { key: WHATSAPP_SETTINGS_KEY },
    select: { value: true },
  });
  if (!row) return DEFAULT_WHATSAPP_SETTINGS;
  try {
    return WhatsAppSchema.parse({ ...DEFAULT_WHATSAPP_SETTINGS, ...JSON.parse(row.value) });
  } catch {
    return DEFAULT_WHATSAPP_SETTINGS;
  }
}

function decrypt(value: string | null, label: string) {
  if (!value) return undefined;
  try {
    return decryptSecret(value) ?? undefined;
  } catch {
    void logError(`Could not decrypt ${label}`, { fallback: "channel disabled until re-entered" });
    return undefined;
  }
}

export async function getSmsConfig(): Promise<SmsConfig | null> {
  const settings = await getStoredSmsSettings();
  if (!settings.enabled) return null;
  const apiKey = decrypt(settings.apiKeyEnc, "stored SMS API key");
  const sender = settings.sender.trim();

  if (settings.provider === "TWILIO") {
    if (!settings.accountSid.trim() || !apiKey || !sender) return null;
    return {
      provider: settings.provider,
      sender,
      accountSid: settings.accountSid.trim(),
      apiKey,
    };
  }

  if (settings.provider === "AFRICAS_TALKING") {
    if (!settings.username.trim() || !apiKey || !sender) return null;
    return {
      provider: settings.provider,
      sender,
      username: settings.username.trim(),
      apiKey,
    };
  }

  const endpoint = settings.endpoint.trim();
  if (!endpoint) return null;
  return {
    provider: settings.provider,
    sender,
    endpoint,
    apiKey,
  };
}

export async function getWhatsAppConfig(): Promise<WhatsAppConfig | null> {
  const settings = await getStoredWhatsAppSettings();
  if (!settings.enabled) return null;
  const accessToken = decrypt(settings.accessTokenEnc, "stored WhatsApp access token");

  if (settings.provider === "META") {
    if (!settings.phoneNumberId.trim() || !accessToken) return null;
    return {
      provider: settings.provider,
      phoneNumberId: settings.phoneNumberId.trim(),
      businessAccountId: settings.businessAccountId.trim() || undefined,
      accessToken,
    };
  }

  if (!settings.accountSid.trim() || !settings.sender.trim() || !accessToken) return null;
  return {
    provider: settings.provider,
    accountSid: settings.accountSid.trim(),
    sender: settings.sender.trim(),
    accessToken,
  };
}

export async function isSmsConfigured() {
  return (await getSmsConfig()) !== null;
}

export async function isWhatsAppConfigured() {
  return (await getWhatsAppConfig()) !== null;
}

export { encryptSecret, secretHint };
