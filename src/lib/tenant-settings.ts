/** Workspace-level email settings stored inside Tenant.settings (JSON). */
export type WorkspaceSmtpSettings = {
  host?: string;
  port?: number;
  secure?: boolean;
  user?: string;
  /** Encrypted with encryptSecret/decryptSecret — never stored in plain text. */
  passEnc?: string;
  from?: string;
  replyTo?: string;
};

function trimmedString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function validPort(value: unknown): number | undefined {
  const port = typeof value === "number" ? value : Number(value);
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : undefined;
}

export function parseWorkspaceSmtp(
  settings: string | null | undefined
): WorkspaceSmtpSettings | null {
  if (!settings) return null;
  try {
    const parsed: unknown = JSON.parse(settings);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const smtp = (parsed as Record<string, unknown>).smtp;
    if (!smtp || typeof smtp !== "object" || Array.isArray(smtp)) return null;
    const raw = smtp as Record<string, unknown>;
    const result: WorkspaceSmtpSettings = {
      host: trimmedString(raw.host),
      port: validPort(raw.port),
      secure: typeof raw.secure === "boolean" ? raw.secure : undefined,
      user: trimmedString(raw.user),
      passEnc: trimmedString(raw.passEnc),
      from: trimmedString(raw.from),
      replyTo: trimmedString(raw.replyTo),
    };
    return Object.values(result).some((value) => value !== undefined) ? result : null;
  } catch {
    return null;
  }
}

export function withWorkspaceSmtp(
  settings: string | null | undefined,
  smtp: WorkspaceSmtpSettings | null
): string {
  let parsed: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(settings || "{}");
    if (value && typeof value === "object" && !Array.isArray(value)) {
      parsed = value as Record<string, unknown>;
    }
  } catch {
    parsed = {};
  }
  const next = { ...parsed };
  if (smtp && Object.values(smtp).some((value) => value !== undefined)) {
    next.smtp = smtp;
  } else {
    delete next.smtp;
  }
  return JSON.stringify(next);
}
