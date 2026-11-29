import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Building2,
  ClipboardList,
  Clock,
  CreditCard,
  TrendingUp,
  Users,
} from "lucide-react";
import { getAdminOverview } from "@/lib/admin-overview";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { PageHeader, Stat, Badge, EmptyState } from "@/components/ui";
import { WorkspaceLogo } from "@/components/WorkspaceLogo";
import { timeAgo } from "@/lib/utils";

export const metadata = { title: "Platform overview" };
export const dynamic = "force-dynamic";

function toneForStatus(status: string): "green" | "amber" | "red" | "slate" | "sky" {
  if (status === "ACTIVE") return "green";
  if (status === "TRIALING") return "amber";
  if (status === "PAST_DUE" || status === "CANCELED") return "red";
  if (status === "PENDING_PAYMENT") return "sky";
  return "slate";
}

export default async function AdminDashboardPage() {
  await requirePlatformAdmin("platform.overview.view");
  const overview = await getAdminOverview();
  const { metrics } = overview;

  return (
    <div>
      <PageHeader
        eyebrow="Platform admin"
        title="Overview"
        subtitle="A live view of workspaces, subscriptions, learning activity and platform health."
        actions={
          <Link href="/admin/workspaces" className="btn-primary btn-sm">
            Manage workspaces <ArrowRight className="size-3.5" />
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Workspaces"
          value={metrics.workspaceCount}
          hint={`${metrics.newTenants} created in the last 7 days`}
          icon={<Building2 className="size-4" />}
        />
        <Stat
          label="Team"
          value={metrics.userCount.toLocaleString()}
          hint={`${metrics.newUsers} new accounts this week`}
          icon={<Users className="size-4" />}
        />
        <Stat
          label="Learning activity"
          value={metrics.attemptCount.toLocaleString()}
          hint={`${metrics.pendingGrading} submissions awaiting grading`}
          icon={<ClipboardList className="size-4" />}
        />
        <Stat
          label="Monthly recurring revenue"
          value={overview.mrrLabel}
          hint={`${metrics.pendingPayments} payment${metrics.pendingPayments === 1 ? "" : "s"} awaiting confirmation`}
          icon={<CreditCard className="size-4" />}
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Workspace reach</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Owners, members and content in each workspace.
              </p>
            </div>
            <Link href="/admin/workspaces" className="btn-ghost btn-sm">
              Manage <ArrowRight className="size-3.5" />
            </Link>
          </div>

          {overview.workspaceSummaries.length === 0 ? (
            <EmptyState
              icon={<Building2 className="size-5" />}
              title="No workspaces yet"
              description="Create a workspace in the control center to get started."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {overview.workspaceSummaries.slice(0, 10).map((workspace) => (
                <div key={workspace.id} className="flex items-center gap-3 px-5 py-3.5">
                  <WorkspaceLogo
                    tenant={{
                      name: workspace.name,
                      logoUrl: workspace.logoUrl,
                      brandColor: workspace.brandColor,
                      updatedAt: workspace.logoUpdatedAt,
                    }}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">{workspace.name}</p>
                    <p className="truncate text-[11px] text-slate-500">
                      {workspace.owner ? workspace.owner.email : "No active owner"} · /{workspace.slug}
                    </p>
                  </div>
                  <div className="hidden items-center gap-4 text-[11px] text-slate-500 sm:flex">
                    <span className="flex items-center gap-1.5" title="Members">
                      <Users className="size-3.5" /> {workspace.memberCount}
                    </span>
                    <span className="flex items-center gap-1.5" title="Courses">
                      <BookOpen className="size-3.5" /> {workspace.courseCount}
                    </span>
                  </div>
                  <Badge tone={toneForStatus(workspace.suspended ? "SUSPENDED" : workspace.status)}>
                    {workspace.suspended ? "Suspended" : workspace.status.toLowerCase()}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-5">
          <section className="card p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <TrendingUp className="size-4 text-brand-500" /> Operations health
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-emerald-50 p-3">
                <p className="text-xl font-bold text-emerald-700">{metrics.activeCount}</p>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700/70">
                  Active
                </p>
              </div>
              <div className="rounded-xl bg-amber-50 p-3">
                <p className="text-xl font-bold text-amber-700">{metrics.trialingCount}</p>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-700/70">
                  Trialing
                </p>
              </div>
              <div className="rounded-xl bg-rose-50 p-3">
                <p className="text-xl font-bold text-rose-700">{metrics.pastDueCount}</p>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-rose-700/70">
                  Past due
                </p>
              </div>
              <div className="rounded-xl bg-slate-100 p-3">
                <p className="text-xl font-bold text-slate-700">{metrics.suspendedCount}</p>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Suspended
                </p>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px]">
              <span className="flex items-center gap-1.5 text-rose-600">
                <AlertCircle className="size-3.5" /> {metrics.errorCount} errors
              </span>
              <span className="flex items-center gap-1.5 text-amber-600">
                <AlertTriangle className="size-3.5" /> {metrics.warnCount} warnings
              </span>
              <span className="flex items-center gap-1.5 text-brand-600">
                <ClipboardList className="size-3.5" /> {metrics.openTickets} open tickets
              </span>
              <Link href="/admin/logs" className="font-semibold text-brand-600 hover:underline">
                View logs
              </Link>
            </div>
          </section>

          <section className="card p-5">
            <h2 className="text-sm font-bold text-slate-900">Subscription mix</h2>
            <div className="mt-3 space-y-3">
              {overview.planDistribution.map((plan) => {
                const share = metrics.workspaceCount
                  ? Math.round((plan.count / metrics.workspaceCount) * 100)
                  : 0;
                return (
                  <div key={plan.id}>
                    <div className="mb-1 flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-700">{plan.name}</span>
                      <span className="text-slate-400">
                        {plan.count} · {share}%
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-brand-500"
                        style={{ width: `${share}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Recent platform logs</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">Errors, warnings and system activity.</p>
            </div>
            <Link href="/admin/logs" className="btn-ghost btn-sm">
              All logs <ArrowRight className="size-3.5" />
            </Link>
          </div>
          {overview.recentLogs.length === 0 ? (
            <EmptyState title="No system logs yet" description="Operational events will appear here." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {overview.recentLogs.map((entry) => (
                <li key={entry.id} className="flex items-start gap-3 px-5 py-3">
                  <span
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${
                      entry.level === "ERROR"
                        ? "bg-rose-500"
                        : entry.level === "WARN"
                          ? "bg-amber-500"
                          : "bg-sky-500"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-slate-800">{entry.message}</p>
                    <p className="truncate text-[11px] text-slate-500">
                      {entry.workspace ? `${entry.workspace} · ` : ""}
                      {entry.source} · {timeAgo(entry.createdAt)}
                    </p>
                  </div>
                  <Badge
                    tone={
                      entry.level === "ERROR"
                        ? "red"
                        : entry.level === "WARN"
                          ? "amber"
                          : "sky"
                    }
                  >
                    {entry.level.toLowerCase()}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Clock className="size-4 text-brand-500" /> This week
          </h2>
          <p className="mt-1 text-[11px] text-slate-500">
            A quick pulse on platform growth and content creation.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-lg font-bold text-slate-900">{metrics.newTenants}</p>
              <p className="text-[11px] text-slate-500">new workspaces</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-lg font-bold text-slate-900">{metrics.newUsers}</p>
              <p className="text-[11px] text-slate-500">new people</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-lg font-bold text-slate-900">{metrics.courseCount}</p>
              <p className="text-[11px] text-slate-500">courses total</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-lg font-bold text-slate-900">{metrics.assessmentCount}</p>
              <p className="text-[11px] text-slate-500">assessments total</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <Link href="/admin/workspaces" className="btn-secondary btn-sm">
              Workspaces
            </Link>
            <Link href="/admin/plans" className="btn-secondary btn-sm">
              Plans & promotions
            </Link>
            <Link href="/admin/logs" className="btn-secondary btn-sm">
              Logs
            </Link>
            <Link href="/admin/support" className="btn-secondary btn-sm">
              Support desk
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
