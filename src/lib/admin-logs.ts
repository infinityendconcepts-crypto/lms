import "server-only";

import { db } from "@/lib/db";
import { formatMoney } from "@/lib/utils";

export type LogLevel = "ERROR" | "WARN" | "INFO" | "DEBUG";
export type LogSource = "SYSTEM" | "AUDIT" | "EMAIL" | "WORKSPACE";
export type LogLevelFilter = "ALL" | LogLevel;
export type LogSourceFilter = "ALL" | LogSource;

export type AdminLogFilters = {
  level: LogLevelFilter;
  source: LogSourceFilter;
  q: string;
  page: number;
};

export type AdminLogEntry = {
  id: string;
  level: LogLevel;
  source: LogSource;
  message: string;
  detail: string | null;
  workspace: string | null;
  createdAt: Date;
};

const PAGE_SIZE = 50;

const LEVELS: LogLevel[] = ["ERROR", "WARN", "INFO", "DEBUG"];
const SOURCES: LogSource[] = ["SYSTEM", "AUDIT", "EMAIL", "WORKSPACE"];

function asLevel(value: string | undefined): LogLevelFilter {
  const upper = value?.toUpperCase();
  return LEVELS.includes(upper as LogLevel) ? (upper as LogLevel) : "ALL";
}

function asSource(value: string | undefined): LogSourceFilter {
  const upper = value?.toUpperCase();
  return SOURCES.includes(upper as LogSource) ? (upper as LogSource) : "ALL";
}

export function normalizeLogFilters(input: {
  level?: string;
  source?: string;
  q?: string;
  page?: string;
}): AdminLogFilters {
  const parsedPage = Number.parseInt(String(input.page ?? "1"), 10);
  return {
    level: asLevel(input.level),
    source: asSource(input.source),
    q: input.q?.trim().slice(0, 200) ?? "",
    page: Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1,
  };
}

function auditLevel(action: string): LogLevel {
  const value = action.toLowerCase();
  if (/(fail|error|denied|invalid|reject|blocked)/.test(value)) return "ERROR";
  if (/(suspend|cancel|delete|remove|revoke|past_due|limit)/.test(value)) return "WARN";
  return "INFO";
}

function emailLevel(kind: string): LogLevel {
  return /(error|fail|bounce|reject)/i.test(kind) ? "ERROR" : "INFO";
}

export async function getAdminLogs(filters: AdminLogFilters) {
  const now = new Date();
  const soon = new Date(now.getTime() + 3 * 86_400_000);

  const [systemLogs, audits, emails, workspaceAlerts, pendingPayments] = await Promise.all([
    db.systemLog.findMany({ orderBy: { createdAt: "desc" }, take: 500 }),
    db.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 500,
      include: {
        actor: { select: { name: true, email: true } },
        tenant: { select: { name: true } },
      },
    }),
    db.emailMessage.findMany({
      orderBy: { createdAt: "desc" },
      take: 500,
      include: { tenant: { select: { name: true } } },
    }),
    db.tenant.findMany({
      where: {
        OR: [
          { suspended: true },
          { subscription: { status: "PAST_DUE" } },
          { trialEndsAt: { gt: now, lte: soon } },
        ],
      },
      select: {
        id: true,
        name: true,
        suspended: true,
        trialEndsAt: true,
        subscription: { select: { status: true } },
      },
    }),
    db.payment.findMany({
      where: { status: "PENDING" },
      select: {
        id: true,
        invoiceNumber: true,
        amount: true,
        currency: true,
        createdAt: true,
        tenant: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  const entries: AdminLogEntry[] = [
    ...systemLogs.map((entry) => ({
      id: entry.id,
      level: (LEVELS.includes(entry.level as LogLevel) ? entry.level : "INFO") as LogLevel,
      source: (SOURCES.includes(entry.source.toUpperCase() as LogSource)
        ? entry.source.toUpperCase()
        : "SYSTEM") as LogSource,
      message: entry.message,
      detail: entry.detail,
      workspace: null,
      createdAt: entry.createdAt,
    })),
    ...audits.map((entry) => ({
      id: entry.id,
      level: auditLevel(entry.action),
      source: "AUDIT" as const,
      message: entry.action,
      detail: [
        entry.tenant?.name ? `workspace ${entry.tenant.name}` : null,
        entry.actor ? `${entry.actor.name} (${entry.actor.email})` : null,
        entry.target ? `target ${entry.target}` : null,
        entry.meta && entry.meta !== "{}" ? entry.meta.slice(0, 400) : null,
      ]
        .filter(Boolean)
        .join(" · ") || null,
      workspace: entry.tenant?.name ?? null,
      createdAt: entry.createdAt,
    })),
    ...emails.map((entry) => ({
      id: entry.id,
      level: emailLevel(entry.kind),
      source: "EMAIL" as const,
      message: entry.subject,
      detail: `to ${entry.to} · ${entry.kind.toLowerCase()} · ${entry.sentAt ? "sent" : "queued"}`,
      workspace: entry.tenant?.name ?? null,
      createdAt: entry.createdAt,
    })),
    ...pendingPayments.map((payment) => ({
      id: `payment-${payment.id}`,
      level: "WARN" as const,
      source: "WORKSPACE" as const,
      message: `Payment ${payment.invoiceNumber} awaiting confirmation`,
      detail: `${formatMoney(payment.amount, payment.currency)} from ${payment.tenant.name}`,
      workspace: payment.tenant.name,
      createdAt: payment.createdAt,
    })),
    ...workspaceAlerts.flatMap((tenant) => {
      const alerts: AdminLogEntry[] = [];
      if (tenant.suspended) {
        alerts.push({
          id: `${tenant.id}-suspended`,
          level: "WARN",
          source: "WORKSPACE",
          message: `Workspace "${tenant.name}" is suspended`,
          detail: "Members cannot access this workspace until it is restored.",
          workspace: tenant.name,
          createdAt: now,
        });
      }
      if (tenant.subscription?.status === "PAST_DUE") {
        alerts.push({
          id: `${tenant.id}-past-due`,
          level: "WARN",
          source: "WORKSPACE",
          message: `Subscription past due for "${tenant.name}"`,
          detail: "Review billing status and follow up with the workspace owner.",
          workspace: tenant.name,
          createdAt: now,
        });
      }
      if (tenant.trialEndsAt && tenant.trialEndsAt > now && tenant.trialEndsAt <= soon) {
        alerts.push({
          id: `${tenant.id}-trial`,
          level: "WARN",
          source: "WORKSPACE",
          message: `Trial ends soon for "${tenant.name}"`,
          detail: `Trial ends ${tenant.trialEndsAt.toISOString().slice(0, 10)}.`,
          workspace: tenant.name,
          createdAt: now,
        });
      }
      return alerts;
    }),
  ];

  const needle = filters.q.toLowerCase();
  const scoped = entries
    .filter((entry) => filters.level === "ALL" || entry.level === filters.level)
    .filter((entry) => filters.source === "ALL" || entry.source === filters.source)
    .filter((entry) => {
      if (!needle) return true;
      return [entry.message, entry.detail, entry.workspace, entry.source, entry.level]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(needle);
    })
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  const counts = {
    all: scoped.length,
    error: scoped.filter((entry) => entry.level === "ERROR").length,
    warn: scoped.filter((entry) => entry.level === "WARN").length,
    info: scoped.filter((entry) => entry.level === "INFO").length,
    debug: scoped.filter((entry) => entry.level === "DEBUG").length,
  };

  const pageCount = Math.max(1, Math.ceil(scoped.length / PAGE_SIZE));
  const page = Math.min(filters.page, pageCount);
  const start = (page - 1) * PAGE_SIZE;

  return {
    entries: scoped.slice(start, start + PAGE_SIZE),
    counts,
    page,
    pageCount,
    total: scoped.length,
    pageSize: PAGE_SIZE,
  };
}
