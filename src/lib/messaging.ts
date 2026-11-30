import "server-only";

import { db } from "@/lib/db";
import { logError } from "@/lib/log";
import { getSmsConfig, getWhatsAppConfig } from "@/lib/messaging-config";

export type ChannelSendResult = {
  id: string;
  status: "SENT" | "FAILED";
  provider: string;
  to: string;
  error?: string;
};

function cleanAddress(value: string) {
  return value.trim().replace(/\s+/g, "");
}

function providerError(responseText: string, fallback: string) {
  const trimmed = responseText.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, 500);
}

async function createLog(input: {
  channel: "SMS" | "WHATSAPP";
  provider: string;
  to: string;
  body: string;
  campaignId?: string | null;
  tenantId?: string | null;
}) {
  return db.channelMessage.create({
    data: {
      channel: input.channel,
      provider: input.provider,
      to: input.to,
      body: input.body.slice(0, 4_000),
      campaignId: input.campaignId ?? null,
      tenantId: input.tenantId ?? null,
      status: "QUEUED",
    },
  });
}

async function finishLog(id: string, status: "SENT" | "FAILED", error?: string) {
  await db.channelMessage.update({
    where: { id },
    data: { status, error: error?.slice(0, 1_000) ?? null, sentAt: status === "SENT" ? new Date() : null },
  });
}

async function postForm(url: string, body: URLSearchParams, headers: Record<string, string> = {}) {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", ...headers },
    body,
    signal: AbortSignal.timeout(15_000),
  });
}

async function sendTwilioSms(config: { accountSid: string; apiKey: string; sender: string }, to: string, body: string) {
  const auth = Buffer.from(`${config.accountSid}:${config.apiKey}`).toString("base64");
  const response = await postForm(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}/Messages.json`,
    new URLSearchParams({ To: to, From: config.sender, Body: body }),
    { Authorization: `Basic ${auth}` }
  );
  const text = await response.text();
  if (!response.ok) throw new Error(providerError(text, `Twilio returned ${response.status}`));
}

async function sendAfricasTalkingSms(
  config: { username: string; apiKey: string; sender: string },
  to: string,
  body: string
) {
  const response = await postForm(
    "https://api.africastalking.com/version1/messaging",
    new URLSearchParams({ username: config.username, to, from: config.sender, message: body }),
    { apiKey: config.apiKey, Accept: "application/json" }
  );
  const text = await response.text();
  if (!response.ok) throw new Error(providerError(text, `Africa's Talking returned ${response.status}`));
}

async function sendCustomSms(
  config: { endpoint: string; sender: string; apiKey?: string },
  to: string,
  body: string
) {
  const response = await fetch(config.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
    },
    body: JSON.stringify({ to, from: config.sender, message: body }),
    signal: AbortSignal.timeout(15_000),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(providerError(text, `SMS endpoint returned ${response.status}`));
}

/** Send an SMS through the configured provider and keep a delivery record. */
export async function sendSms(input: {
  to: string;
  body: string;
  campaignId?: string | null;
  tenantId?: string | null;
}): Promise<ChannelSendResult> {
  const to = cleanAddress(input.to);
  const body = input.body.trim();
  const config = await getSmsConfig();
  const provider = config?.provider ?? "UNCONFIGURED";
  const log = await createLog({
    channel: "SMS",
    provider,
    to,
    body,
    campaignId: input.campaignId,
    tenantId: input.tenantId,
  });

  if (!config) {
    const error = "SMS is not configured. Add provider details under Settings → SMS.";
    await finishLog(log.id, "FAILED", error);
    return { id: log.id, status: "FAILED", provider, to, error };
  }
  if (!to || !body) {
    const error = "A recipient and message body are required.";
    await finishLog(log.id, "FAILED", error);
    return { id: log.id, status: "FAILED", provider, to, error };
  }

  try {
    if (config.provider === "TWILIO") {
      await sendTwilioSms({ accountSid: config.accountSid!, apiKey: config.apiKey!, sender: config.sender }, to, body);
    } else if (config.provider === "AFRICAS_TALKING") {
      await sendAfricasTalkingSms(
        { username: config.username!, apiKey: config.apiKey!, sender: config.sender },
        to,
        body
      );
    } else {
      await sendCustomSms(
        { endpoint: config.endpoint!, sender: config.sender, apiKey: config.apiKey },
        to,
        body
      );
    }
    await finishLog(log.id, "SENT");
    return { id: log.id, status: "SENT", provider, to };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await finishLog(log.id, "FAILED", message);
    await logError("Failed to send SMS", { to, provider, error: message });
    return { id: log.id, status: "FAILED", provider, to, error: message };
  }
}

function whatsappAddress(value: string) {
  const trimmed = cleanAddress(value);
  return trimmed.toLowerCase().startsWith("whatsapp:") ? trimmed : `whatsapp:${trimmed}`;
}

async function sendMetaWhatsApp(
  config: { phoneNumberId: string; accessToken: string },
  to: string,
  body: string
) {
  const response = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(config.phoneNumberId)}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: to.replace(/^\+/, ""),
        type: "text",
        text: { preview_url: false, body },
      }),
      signal: AbortSignal.timeout(15_000),
    }
  );
  const text = await response.text();
  if (!response.ok) throw new Error(providerError(text, `Meta returned ${response.status}`));
}

async function sendTwilioWhatsApp(
  config: { accountSid: string; accessToken: string; sender: string },
  to: string,
  body: string
) {
  const auth = Buffer.from(`${config.accountSid}:${config.accessToken}`).toString("base64");
  const response = await postForm(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}/Messages.json`,
    new URLSearchParams({
      To: whatsappAddress(to),
      From: whatsappAddress(config.sender),
      Body: body,
    }),
    { Authorization: `Basic ${auth}` }
  );
  const text = await response.text();
  if (!response.ok) throw new Error(providerError(text, `Twilio returned ${response.status}`));
}

/** Send a WhatsApp message through Meta Cloud API or Twilio. */
export async function sendWhatsApp(input: {
  to: string;
  body: string;
  campaignId?: string | null;
  tenantId?: string | null;
}): Promise<ChannelSendResult> {
  const to = cleanAddress(input.to);
  const body = input.body.trim();
  const config = await getWhatsAppConfig();
  const provider = config?.provider ?? "UNCONFIGURED";
  const log = await createLog({
    channel: "WHATSAPP",
    provider,
    to,
    body,
    campaignId: input.campaignId,
    tenantId: input.tenantId,
  });

  if (!config) {
    const error = "WhatsApp is not configured. Add provider details under Settings → WhatsApp.";
    await finishLog(log.id, "FAILED", error);
    return { id: log.id, status: "FAILED", provider, to, error };
  }
  if (!to || !body) {
    const error = "A recipient and message body are required.";
    await finishLog(log.id, "FAILED", error);
    return { id: log.id, status: "FAILED", provider, to, error };
  }

  try {
    if (config.provider === "META") {
      await sendMetaWhatsApp(
        { phoneNumberId: config.phoneNumberId!, accessToken: config.accessToken! },
        to,
        body
      );
    } else {
      await sendTwilioWhatsApp(
        { accountSid: config.accountSid!, accessToken: config.accessToken!, sender: config.sender! },
        to,
        body
      );
    }
    await finishLog(log.id, "SENT");
    return { id: log.id, status: "SENT", provider, to };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await finishLog(log.id, "FAILED", message);
    await logError("Failed to send WhatsApp message", { to, provider, error: message });
    return { id: log.id, status: "FAILED", provider, to, error: message };
  }
}
