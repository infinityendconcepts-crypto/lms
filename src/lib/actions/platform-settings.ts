"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { sendEmail } from "@/lib/email";
import { requirePlatformAdmin } from "@/lib/platform-access";
import {
  DEFAULT_PLATFORM_SMTP,
  PLATFORM_SMTP_KEY,
  encryptSecret,
  getStoredPlatformSmtp,
  secretHint,
  type PlatformSmtpSettings,
} from "@/lib/platform-smtp";

function text(formData: FormData, key: string, max = 500) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function fail(message: string): never {
  redirect(`/admin/settings?error=${encodeURIComponent(message)}`);
}

export async function savePlatformSmtpAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.settings.manage");
  const enabled = formData.get("enabled") === "on";
  const host = text(formData, "host", 200);
  const from = text(formData, "from", 200);
  const user = text(formData, "user", 200);
  const replyTo = text(formData, "replyTo", 200);
  const rawPort = text(formData, "port", 10);
  const port = rawPort ? Number(rawPort) : DEFAULT_PLATFORM_SMTP.port;

  if (enabled && (!host || !from)) fail("Host and From address are required when SMTP is enabled");
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail("SMTP port must be between 1 and 65535");

  const current = await getStoredPlatformSmtp();
  const password = text(formData, "pass", 500);
  const clearPassword = formData.get("clearPass") === "on";
  const value: PlatformSmtpSettings = {
    enabled,
    host,
    port,
    secure: formData.get("secure") === "on",
    user,
    passEnc: clearPassword ? null : password ? encryptSecret(password) : current.passEnc,
    passHint: clearPassword ? null : password ? secretHint(password) : current.passHint,
    from,
    replyTo,
  };

  await db.platformSetting.upsert({
    where: { key: PLATFORM_SMTP_KEY },
    create: { key: PLATFORM_SMTP_KEY, value: JSON.stringify(value) },
    update: { value: JSON.stringify(value) },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.platform_smtp.updated",
    target: PLATFORM_SMTP_KEY,
    meta: { enabled, host, port, from, hasPassword: Boolean(value.passEnc) },
  });
  revalidatePath("/admin/settings");
  revalidatePath("/dashboard/settings");
  redirect("/admin/settings?saved=Platform+SMTP+settings+saved");
}

export async function sendPlatformTestEmailAction() {
  const { session } = await requirePlatformAdmin("platform.settings.manage");
  await sendEmail({
    to: session.user.email,
    subject: "Platform SMTP test",
    body: "This test confirms that Nkanyezi LMS can deliver email through the platform transport. If SMTP is not configured, the message stays in the in-app outbox.",
    tenantId: null,
    kind: "SYSTEM",
  });
  revalidatePath("/admin/settings");
  revalidatePath("/admin/outbox");
  redirect("/admin/settings?saved=Test+email+queued");
}
