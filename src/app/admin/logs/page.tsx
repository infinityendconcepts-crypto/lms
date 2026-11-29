import Link from "next/link";
import { AlertCircle, AlertTriangle, Info, RotateCcw } from "lucide-react";
import {
  getAdminLogs,
  normalizeLogFilters,
  type AdminLogFilters,
  type AdminLogEntry,
} from "@/lib/admin-logs";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { PageHeader, Badge, EmptyState } from "@/components/ui";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Platform logs" };
export const dynamic = "force-dynamic";

function pageHref(page: number, filters: AdminLogFilters) {
  const params = new URLSearchParams();
  if (filters.level !== "ALL") params.set("level", filters.level);
  if (filters.source !== "ALL") params.set("source", filters.source);
  if (filters.q) params.set("q", filters.q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/admin/logs${query ? `?${query}` : ""}`;
}

function levelTone(level: AdminLogEntry["level"]) {
  if (level === "ERROR") return "red" as const;
  if (level === "WARN") return "amber" as const;
  if (level === "DEBUG") return "slate" as const;
  return "sky" as const;
}

function LevelIcon({ level }: { level: AdminLogEntry["level"] }) {
  if (level === "ERROR") return <AlertCircle className="size-4 text-rose-500" />;
  if (level === "WARN") return <AlertTriangle className="size-4 text-amber-500" />;
  return <Info className="size-4 text-sky-500" />;
}

export default async function AdminLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ level?: string; source?: string; q?: string; page?: string }>;
}) {
  await requirePlatformAdmin("platform.logs.view");
  const filters = normalizeLogFilters(await searchParams);
  const logs = await getAdminLogs(filters);
  const first = logs.total === 0 ? 0 : (logs.page - 1) * logs.pageSize + 1;
  const last = Math.min(logs.page * logs.pageSize, logs.total);

  return (
    <div>
      <PageHeader
        eyebrow="Platform admin"
        title="Logs"
        subtitle="Operational errors, warnings, audit activity, email delivery and workspace health in one place."
        actions={
          <Link href="/admin/dashboard" className="btn-secondary btn-sm">
            Back to overview
          </Link>
        }
      />

      <form method="get" className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_160px_160px_auto]">
        <div>
          <label className="label" htmlFor="log-search">
            Search
          </label>
          <input
            id="log-search"
            name="q"
            defaultValue={filters.q}
            placeholder="Message, workspace, email…"
            className="input"
          />
        </div>
        <div>
          <label className="label" htmlFor="log-level">
            Level
          </label>
          <select id="log-level" name="level" defaultValue={filters.level} className="select">
            <option value="ALL">All levels</option>
            <option value="ERROR">Errors</option>
            <option value="WARN">Warnings</option>
            <option value="INFO">Info</option>
            <option value="DEBUG">Debug</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="log-source">
            Source
          </label>
          <select id="log-source" name="source" defaultValue={filters.source} className="select">
            <option value="ALL">All sources</option>
            <option value="SYSTEM">System</option>
            <option value="AUDIT">Audit</option>
            <option value="EMAIL">Email</option>
            <option value="WORKSPACE">Workspace</option>
          </select>
        </div>
        <div className="flex items-end gap-2">
          <button type="submit" className="btn-primary h-10 px-4">
            Apply
          </button>
          <Link href="/admin/logs" className="btn-ghost h-10 px-3" title="Reset filters">
            <RotateCcw className="size-3.5" />
          </Link>
        </div>
      </form>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card flex items-center justify-between p-4">
          <div>
            <p className="stat-label">Matching entries</p>
            <p className="stat-value">{logs.counts.all.toLocaleString()}</p>
          </div>
          <Info className="size-5 text-slate-300" />
        </div>
        <div className="card flex items-center justify-between p-4">
          <div>
            <p className="stat-label">Errors</p>
            <p className="stat-value text-rose-600">{logs.counts.error.toLocaleString()}</p>
          </div>
          <AlertCircle className="size-5 text-rose-300" />
        </div>
        <div className="card flex items-center justify-between p-4">
          <div>
            <p className="stat-label">Warnings</p>
            <p className="stat-value text-amber-600">{logs.counts.warn.toLocaleString()}</p>
          </div>
          <AlertTriangle className="size-5 text-amber-300" />
        </div>
        <div className="card flex items-center justify-between p-4">
          <div>
            <p className="stat-label">Info & debug</p>
            <p className="stat-value">{(logs.counts.info + logs.counts.debug).toLocaleString()}</p>
          </div>
          <Info className="size-5 text-sky-300" />
        </div>
      </div>

      <section className="card mt-5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Activity</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Showing {first}–{last} of {logs.total.toLocaleString()} entries · newest first
            </p>
          </div>
          <Badge tone="slate">Page {logs.page} of {logs.pageCount}</Badge>
        </div>

        {logs.entries.length === 0 ? (
          <EmptyState
            icon={<Info className="size-5" />}
            title="No matching logs"
            description="Adjust the filters or check back after an error or workspace event occurs."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {logs.entries.map((entry) => (
              <li key={`${entry.source}-${entry.id}`} className="flex items-start gap-3 px-5 py-3.5">
                <span className="mt-0.5 shrink-0">
                  <LevelIcon level={entry.level} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900">{entry.message}</p>
                    {entry.workspace && <Badge tone="brand">{entry.workspace}</Badge>}
                  </div>
                  {entry.detail && (
                    <p className="mt-0.5 break-words text-[11px] leading-5 text-slate-500" title={entry.detail}>
                      {entry.detail}
                    </p>
                  )}
                  <p className="mt-1 text-[10px] text-slate-400">
                    {entry.source} · {formatDate(entry.createdAt, true)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  <Badge tone={levelTone(entry.level)}>{entry.level.toLowerCase()}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {logs.pageCount > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <Link
            href={pageHref(Math.max(1, logs.page - 1), filters)}
            className={`btn-secondary btn-sm ${logs.page <= 1 ? "pointer-events-none opacity-40" : ""}`}
          >
            Previous
          </Link>
          <span className="text-[11px] text-slate-500">
            {logs.page} / {logs.pageCount}
          </span>
          <Link
            href={pageHref(Math.min(logs.pageCount, logs.page + 1), filters)}
            className={`btn-secondary btn-sm ${logs.page >= logs.pageCount ? "pointer-events-none opacity-40" : ""}`}
          >
            Next
          </Link>
        </div>
      )}
    </div>
  );
}
