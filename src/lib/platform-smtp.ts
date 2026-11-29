import "server-only";

import { z } from "zod";
import { db } from "@/lib/db";
import { decryptSecret, encryptSecret, secretHint } from "@/lib/ai/crypto";
import { logError } from "@/lib/log";

export const PLATFORM_SMTP_KEY = "platform_smtp";

export type PlatformSmtpSettings = {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  passEnc: string | null;
  passHint: string | null;
  from: string;
  replyTo: string;
};

export type PlatformSmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
  replyTo?: string;
};

const SettingsSchema = z.object({
  enabled: z.boolean(),
  host: z.string(),
  port: z.number().int().min(1).max(65535),
  secure: z.boolean(),
  user: z.string(),
  passEnc: z.string().nullable(),
  passHint: z.string().nullable(),
  from: z.string(),
  replyTo: z.string(),
});

export const DEFAULT_PLATFORM_SMTP: PlatformSmtpSettings = {
  enabled: false,
  host: "",
  port: 587,
  secure: false,
  user: "",
  passEnc: null,
  passHint: null,
  from: "",
  replyTo: "",
};

export async function getStoredPlatformSmtp(): Promise<PlatformSmtpSettings> {
  const row = await db.platformSetting.findUnique({
    where: { key: PLATFORM_SMTP_KEY },
    select: { value: true },
  });
  if (!row) return DEFAULT_PLATFORM_SMTP;
  try {
    return SettingsSchema.parse({ ...DEFAULT_PLATFORM_SMTP, ...JSON.parse(row.value) });
  } catch {
    return DEFAULT_PLATFORM_SMTP;
  }
}

/** Decrypted transport configured through /admin/settings. */
export async function getPlatformSmtpConfig(): Promise<PlatformSmtpConfig | null> {
  const settings = await getStoredPlatformSmtp();
  const host = settings.host.trim();
  const from = settings.from.trim() || settings.user.trim();
  if (!settings.enabled || !host || !from) return null;

  let pass: string | undefined;
  if (settings.passEnc) {
    try {
      pass = decryptSecret(settings.passEnc) ?? undefined;
    } catch {
      await logError("Could not decrypt platform SMTP password", {
        host,
        fallback: "environment SMTP settings",
      });
    }
  }

  return {
    host,
    port: settings.port,
    secure: settings.secure,
    user: settings.user.trim() || undefined,
    pass,
    from,
    replyTo: settings.replyTo.trim() || undefined,
  };
}

export async function isPlatformSmtpConfigured() {
  return (await getPlatformSmtpConfig()) !== null;
}

export { encryptSecret, secretHint };
