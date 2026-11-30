"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { sendSms, sendWhatsApp } from "@/lib/messaging";
import {
  DEFAULT_SMS_SETTINGS,
  DEFAULT_WHATSAPP_SETTINGS,
  SMS_SETTINGS_KEY,
  WHATSAPP_SETTINGS_KEY,
  encryptSecret,
  getStoredSmsSettings,
  getStoredWhatsAppSettings,
  isSmsProvider,
  isWhatsAppProvider,
  secretHint,
  type SmsSettings,
  type WhatsAppSettings,
} from "@/lib/messaging-config";

function text(formData: FormData, key: string, max = 500) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function fail(tab: "sms" | "whatsapp", message: string): never {
  redirect(`/admin/settings?tab=${tab}&error=${encodeURIComponent(message)}`);
}

function done(tab: "sms" | "whatsapp", message: string): never {
  revalidatePath("/admin/settings");
  redirect(`/admin/settings?tab=${tab}&saved=${encodeURIComponent(message)}`);
}

export async function saveSmsSettingsAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.settings.manage");
  const enabled = formData.get("enabled") === "on";
  const providerRaw = text(formData, "provider", 40);
  const provider = isSmsProvider(providerRaw) ? providerRaw : DEFAULT_SMS_SETTINGS.provider;
  const sender = text(formData, "sender", 120);
  const accountSid = text(formData, "accountSid", 200);
  const username = text(formData, "username", 120);
  const endpoint = text(formData, "endpoint", 1_000);
  const secret = text(formData, "apiKey", 1_000);
  const clearSecret = formData.get("clearApiKey") === "on";
  const current = await getStoredSmsSettings();

  if (enabled) {
    if (!sender) fail("sms", "A sender ID or from number is required");
    if (provider === "TWILIO" && !accountSid) fail("sms", "Twilio Account SID is required");
    if (provider === "AFRICAS_TALKING" && !username) fail("sms", "Africa's Talking username is required");
    if (provider === "CUSTOM") {
      if (!endpoint) fail("sms", "A custom endpoint URL is required");
      try {
        new URL(endpoint);
      } catch {
        fail("sms", "The custom endpoint must be a valid URL");
      }
    }
    if (!secret && !current.apiKeyEnc && !clearSecret) fail("sms", "An API key or auth token is required");
  }

  const value: SmsSettings = {
    enabled,
    provider,
    sender,
    accountSid,
    username,
    endpoint,
    apiKeyEnc: clearSecret ? null : secret ? encryptSecret(secret) : current.apiKeyEnc,
    apiKeyHint: clearSecret ? null : secret ? secretHint(secret) : current.apiKeyHint,
  };

  await db.platformSetting.upsert({
    where: { key: SMS_SETTINGS_KEY },
    create: { key: SMS_SETTINGS_KEY, value: JSON.stringify(value) },
    update: { value: JSON.stringify(value) },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.sms_settings.updated",
    target: SMS_SETTINGS_KEY,
    meta: { enabled, provider, sender, hasSecret: Boolean(value.apiKeyEnc) },
  });
  done("sms", "SMS settings saved");
}

export async function saveWhatsAppSettingsAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.settings.manage");
  const enabled = formData.get("enabled") === "on";
  const providerRaw = text(formData, "provider", 40);
  const provider = isWhatsAppProvider(providerRaw)
    ? providerRaw
    : DEFAULT_WHATSAPP_SETTINGS.provider;
  const accountSid = text(formData, "accountSid", 200);
  const phoneNumberId = text(formData, "phoneNumberId", 200);
  const businessAccountId = text(formData, "businessAccountId", 200);
  const sender = text(formData, "sender", 120);
  const secret = text(formData, "accessToken", 1_000);
  const clearSecret = formData.get("clearAccessToken") === "on";
  const current = await getStoredWhatsAppSettings();

  if (enabled) {
    if (provider === "META" && !phoneNumberId) fail("whatsapp", "Meta phone number ID is required");
    if (provider === "TWILIO") {
      if (!accountSid) fail("whatsapp", "Twilio Account SID is required");
      if (!sender) fail("whatsapp", "A Twilio WhatsApp sender number is required");
    }
    if (!secret && !current.accessTokenEnc && !clearSecret) {
      fail("whatsapp", "An access token is required");
    }
  }

  const value: WhatsAppSettings = {
    enabled,
    provider,
    accountSid,
    phoneNumberId,
    businessAccountId,
    sender,
    accessTokenEnc: clearSecret ? null : secret ? encryptSecret(secret) : current.accessTokenEnc,
    accessTokenHint: clearSecret
      ? null
      : secret
        ? secretHint(secret)
        : current.accessTokenHint,
  };

  await db.platformSetting.upsert({
    where: { key: WHATSAPP_SETTINGS_KEY },
    create: { key: WHATSAPP_SETTINGS_KEY, value: JSON.stringify(value) },
    update: { value: JSON.stringify(value) },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.whatsapp_settings.updated",
    target: WHATSAPP_SETTINGS_KEY,
    meta: { enabled, provider, phoneNumberId, hasSecret: Boolean(value.accessTokenEnc) },
  });
  done("whatsapp", "WhatsApp settings saved");
}

export async function sendTestSmsAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.settings.manage");
  const to = text(formData, "to", 40);
  if (!to) fail("sms", "Enter a phone number for the test message");
  const result = await sendSms({
    to,
    body: "This is a test SMS from Nkanyezi LMS. Your SMS channel is connected.",
  });
  await audit({
    actorId: session.user.id,
    action: "admin.sms.test_sent",
    target: to,
    meta: { status: result.status, provider: result.provider, error: result.error },
  });
  if (result.status === "FAILED") fail("sms", result.error ?? "Test SMS failed");
  done("sms", `Test SMS sent through ${result.provider}`);
}

export async function sendTestWhatsAppAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.settings.manage");
  const to = text(formData, "to", 40);
  if (!to) fail("whatsapp", "Enter a phone number for the test message");
  const result = await sendWhatsApp({
    to,
    body: "This is a test WhatsApp message from Nkanyezi LMS. Your WhatsApp channel is connected.",
  });
  await audit({
    actorId: session.user.id,
    action: "admin.whatsapp.test_sent",
    target: to,
    meta: { status: result.status, provider: result.provider, error: result.error },
  });
  if (result.status === "FAILED") fail("whatsapp", result.error ?? "Test WhatsApp message failed");
  done("whatsapp", `Test WhatsApp message sent through ${result.provider}`);
}
