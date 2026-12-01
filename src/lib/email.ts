import "server-only";

import { createHash } from "node:crypto";
import nodemailer, { type Transporter } from "nodemailer";
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/ai/crypto";
import { logError } from "@/lib/log";
import { getPlatformSmtpConfig, isPlatformSmtpConfigured } from "@/lib/platform-smtp";
import { parseWorkspaceSmtp } from "@/lib/tenant-settings";

type SmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
  replyTo?: string;
};

/** Platform-wide defaults from environment variables. */
function envSmtpConfig(): SmtpConfig | null {
  const host = process.env.SMTP_HOST?.trim();
  const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim();
  if (!host || !from) return null;
  const port = Number(process.env.SMTP_PORT ?? "587");
  const secure = process.env.SMTP_SECURE
    ? process.env.SMTP_SECURE === "true"
    : port === 465;
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  return {
    host,
    port: Number.isFinite(port) ? port : 587,
    secure,
    user: user || undefined,
    pass: pass || undefined,
    from,
    replyTo: process.env.SMTP_REPLY_TO?.trim() || undefined,
  };
}

/**
 * Workspace settings override the platform defaults. A workspace can override
 * just the From/Reply-To addresses while keeping the global transport, or set
 * a complete custom SMTP server. With neither configured, email stays in the
 * in-app outbox.
 */
export async function smtpConfigForTenant(
  tenantId?: string | null
): Promise<SmtpConfig | null> {
  // Platform-admin SMTP settings take precedence over environment defaults.
  const defaults = (await getPlatformSmtpConfig()) ?? envSmtpConfig();
  if (!tenantId) return defaults;

  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { settings: true },
  });
  const custom = parseWorkspaceSmtp(tenant?.settings);
  if (!custom) return defaults;

  const host = custom.host || defaults?.host;
  const from = custom.from || defaults?.from;
  if (!host || !from) return null;

  const port = custom.port ?? defaults?.port ?? 587;
  const pass = custom.passEnc ? decryptSecret(custom.passEnc) ?? undefined : undefined;
  if (!pass && custom.passEnc) {
    console.error("[email] Could not decrypt workspace SMTP password; using default credentials");
    await logError(
      "Could not decrypt workspace SMTP password",
      { host: custom.host, fallback: "platform default credentials" },
      tenantId
    );
  }

  return {
    host,
    port,
    secure: custom.secure ?? defaults?.secure ?? port === 465,
    user: custom.user || defaults?.user,
    pass: pass || defaults?.pass,
    from,
    replyTo: custom.replyTo || defaults?.replyTo,
  };
}

const transporterCache = new Map<string, Transporter>();

function transporterKey(cfg: SmtpConfig) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        user: cfg.user,
        pass: cfg.pass,
        from: cfg.from,
        replyTo: cfg.replyTo,
      })
    )
    .digest("hex");
}

function getTransporter(cfg: SmtpConfig) {
  const key = transporterKey(cfg);
  const cached = transporterCache.get(key);
  if (cached) return cached;
  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: cfg.user ? { user: cfg.user, pass: cfg.pass ?? "" } : undefined,
  });
  transporterCache.set(key, transporter);
  return transporter;
}

export function isSmtpConfigured() {
  return envSmtpConfig() !== null;
}

/** Includes SMTP configured through /admin/settings, not just environment variables. */
export async function isSmtpConfiguredAsync() {
  return (await isPlatformSmtpConfigured()) || isSmtpConfigured();
}

/**
 * Persists every email to the in-app outbox and sends it via the workspace's
 * SMTP config when available, otherwise the platform defaults. Without either,
 * messages remain in the outbox for local/dev testing.
 */
export async function sendEmail(input: {
  to: string;
  subject: string;
  body: string;
  html?: string;
  tenantId?: string | null;
  kind?: string;
}) {
  const message = await db.emailMessage.create({
    data: {
      to: input.to,
      subject: input.subject,
      body: input.body,
      tenantId: input.tenantId ?? null,
      kind: input.kind ?? "GENERAL",
    },
  });

  const cfg = await smtpConfigForTenant(input.tenantId);
  if (cfg) {
    try {
      await getTransporter(cfg).sendMail({
        from: cfg.from,
        to: input.to,
        subject: input.subject,
        text: input.body,
        ...(input.html ? { html: input.html } : {}),
        replyTo: cfg.replyTo,
      });
      await db.emailMessage.update({
        where: { id: message.id },
        data: { sentAt: new Date() },
      });
      return { ...message, sentAt: new Date() };
    } catch (error) {
      console.error(`[email] Failed to send ${input.kind ?? "GENERAL"} to ${input.to}`, error);
      await logError(
        `Failed to send ${input.kind ?? "GENERAL"} email`,
        { to: input.to, subject: input.subject, error: String(error) },
        input.tenantId
      );
      return message;
    }
  }

  await db.emailMessage.update({
    where: { id: message.id },
    data: { sentAt: new Date() },
  });
  console.log(`\n📧 [${input.kind ?? "GENERAL"}] → ${input.to}\n   ${input.subject}\n`);
  return { ...message, sentAt: new Date() };
}

export function appUrl(path = "") {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  return `${base.replace(/\/$/, "")}${path}`;
}
