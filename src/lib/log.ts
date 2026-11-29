import "server-only";

import { db } from "@/lib/db";

export type LogLevel = "ERROR" | "WARN" | "INFO" | "DEBUG";

function serializeDetail(detail?: string | Record<string, unknown> | unknown[]) {
  if (detail === undefined || detail === null) return null;
  if (typeof detail === "string") return detail;
  try {
    return JSON.stringify(detail);
  } catch {
    return String(detail);
  }
}

/** Persist a platform-visible log entry. Logging must never break the caller. */
export async function logSystem(input: {
  level: LogLevel;
  message: string;
  source?: string;
  detail?: string | Record<string, unknown> | unknown[];
  tenantId?: string | null;
}) {
  try {
    await db.systemLog.create({
      data: {
        level: input.level,
        source: input.source?.trim() || "system",
        message: input.message.slice(0, 1_000),
        detail: serializeDetail(input.detail),
        tenantId: input.tenantId ?? null,
      },
    });
  } catch (error) {
    console.error("[log] Failed to persist system log", error);
  }
}

export const logError = (message: string, detail?: Parameters<typeof logSystem>[0]["detail"], tenantId?: string | null) =>
  logSystem({ level: "ERROR", message, detail, tenantId, source: "system" });

export const logWarn = (message: string, detail?: Parameters<typeof logSystem>[0]["detail"], tenantId?: string | null) =>
  logSystem({ level: "WARN", message, detail, tenantId, source: "system" });

export const logInfo = (message: string, detail?: Parameters<typeof logSystem>[0]["detail"], tenantId?: string | null) =>
  logSystem({ level: "INFO", message, detail, tenantId, source: "system" });
