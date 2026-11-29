import Link from "next/link";
import {
  CalendarClock,
  ExternalLink,
  Link2,
  Plus,
  Settings,
  Trash2,
  Video,
} from "lucide-react";
import { db } from "@/lib/db";
import { requireTenant, ROLE_LABELS } from "@/lib/tenant";
import {
  createWorkspaceMeetingAction,
  removeWorkspaceMeetingAction,
} from "@/lib/actions/meetings";
import {
  MEETING_PROVIDERS,
  meetingProviderLabel,
} from "@/lib/meeting-integrations";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Meetings" };

export default async function MeetingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    created?: string;
    removed?: string;
    error?: string;
    warn?: string;
  }>;
}) {
  const sp = await searchParams;
  const ctx = await requireTenant("TEACHER");

  const [integrations, meetings, lessons] = await Promise.all([
    db.meetingIntegration.findMany({
      where: { tenantId: ctx.tenant.id },
      orderBy: { createdAt: "asc" },
    }),
    db.workspaceMeeting.findMany({
      where: { tenantId: ctx.tenant.id },
      include: {
        lesson: {
          select: {
            title: true,
            course: { select: { title: true } },
          },
        },
        createdBy: { select: { name: true } },
      },
      orderBy: [{ startsAt: "asc" }, { createdAt: "desc" }],
    }),
    db.lesson.findMany({
      where: { course: { tenantId: ctx.tenant.id } },
      select: {
        id: true,
        title: true,
        course: { select: { title: true } },
      },
      orderBy: [{ course: { title: "asc" } }, { order: "asc" }],
    }),
  ]);

  const availableProviders = MEETING_PROVIDERS.filter((provider) =>
    integrations.some((row) => row.provider === provider.id && row.enabled)
  );

  const banner = sp.error
    ? { tone: "error" as const, message: sp.error }
    : sp.warn
      ? { tone: "warn" as const, message: sp.warn }
      : sp.created
        ? { tone: "ok" as const, message: "Meeting created. The join link is ready below." }
        : sp.removed
          ? { tone: "ok" as const, message: "Meeting removed from this workspace." }
          : null;

  const activeCount = meetings.filter((meeting) => meeting.status === "ACTIVE").length;

  return (
    <div>
      <PageHeader
        eyebrow={`${ctx.tenant.name} · ${ROLE_LABELS[ctx.role]}`}
        title="Meetings"
        subtitle="Create Zoom and Microsoft Teams meetings from your workspace and attach them to lessons."
        actions={
          <Link href="/dashboard/settings?tab=meetings" className="btn-secondary btn-sm">
            <Settings className="size-3.5" /> Integrations
          </Link>
        }
      />

      {banner && (
        <div
          className={`mb-5 rounded-xl border px-4 py-3 text-sm ${
            banner.tone === "error"
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : banner.tone === "warn"
                ? "border-amber-200 bg-amber-50 text-amber-700"
                : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {banner.message}
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(320px,0.85fr)_minmax(0,1.4fr)]">
        {availableProviders.length === 0 ? (
          <div className="card-pad">
            <EmptyState
              icon={<Video className="size-5" />}
              title="No meeting provider connected"
              description="Add Zoom or Microsoft Teams credentials in workspace settings, then come back to schedule a meeting."
              action={
                <Link href="/dashboard/settings?tab=meetings" className="btn-primary btn-sm">
                  Add credentials <Settings className="size-3.5" />
                </Link>
              }
            />
          </div>
        ) : (
          <form action={createWorkspaceMeetingAction} className="card-pad grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Plus className="size-4 text-slate-400" /> New meeting
              </h2>
              <p className="mt-1 text-[11px] text-slate-500">
                Times are entered in UTC. Attaching a lesson replaces that lesson&apos;s meeting link.
              </p>
            </div>

            <div>
              <label className="label" htmlFor="meeting-provider">Provider</label>
              <select id="meeting-provider" name="provider" className="input" required>
                {availableProviders.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="meeting-duration">Duration (minutes)</label>
              <input
                id="meeting-duration"
                name="durationMin"
                type="number"
                min={15}
                max={480}
                step={15}
                defaultValue={60}
                className="input"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label className="label" htmlFor="meeting-title">Meeting title</label>
              <input
                id="meeting-title"
                name="title"
                placeholder="Algebra catch-up"
                className="input"
                maxLength={120}
                required
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="meeting-start">Start time (UTC)</label>
              <input
                id="meeting-start"
                name="startsAt"
                type="datetime-local"
                className="input"
                required
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="meeting-lesson">Attach to lesson (optional)</label>
              <select id="meeting-lesson" name="lessonId" className="input" defaultValue="">
                <option value="">No lesson — workspace meeting only</option>
                {lessons.map((lesson) => (
                  <option key={lesson.id} value={lesson.id}>
                    {lesson.course.title} · {lesson.title}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[10px] text-slate-400">
                Learners see the join link on that lesson page.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 sm:col-span-2">
              <p className="text-[10px] text-slate-400">
                {availableProviders.length} provider{availableProviders.length === 1 ? "" : "s"} ready
              </p>
              <SubmitButton pendingText="Creating…">
                <Video className="size-4" /> Create meeting
              </SubmitButton>
            </div>
          </form>
        )}

        <div>
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">Workspace meetings</h2>
              <Badge tone={activeCount > 0 ? "green" : "slate"}>{activeCount} active</Badge>
            </div>
          </div>

          {meetings.length === 0 ? (
            <EmptyState
              icon={<CalendarClock className="size-5" />}
              title="No meetings yet"
              description="Create your first Zoom or Teams meeting to see it listed here."
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Meeting</th>
                    <th>When</th>
                    <th>Links</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {meetings.map((meeting) => (
                    <tr key={meeting.id}>
                      <td>
                        <p className="text-xs font-semibold text-slate-900">{meeting.title}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge tone={meeting.provider === "ZOOM" ? "brand" : "sky"}>
                            {meetingProviderLabel(meeting.provider)}
                          </Badge>
                          {meeting.status !== "ACTIVE" && <Badge tone="slate">{meeting.status}</Badge>}
                        </div>
                        {meeting.lesson && (
                          <p className="mt-1 flex items-center gap-1 text-[10px] text-slate-400">
                            <Link2 className="size-3" />
                            {meeting.lesson.course.title} · {meeting.lesson.title}
                          </p>
                        )}
                      </td>
                      <td>
                        <p className="text-xs text-slate-800">{formatDate(meeting.startsAt, true)}</p>
                        <p className="text-[10px] text-slate-400">{meeting.durationMin} min</p>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1.5">
                          <a
                            href={meeting.joinUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="btn-secondary btn-sm"
                          >
                            Join <ExternalLink className="size-3" />
                          </a>
                          {meeting.hostUrl && (
                            <a
                              href={meeting.hostUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="btn-ghost btn-sm"
                            >
                              Host
                            </a>
                          )}
                        </div>
                      </td>
                      <td>
                        <form action={removeWorkspaceMeetingAction}>
                          <input type="hidden" name="meetingId" value={meeting.id} />
                          <SubmitButton
                            variant="danger"
                            className="btn-sm"
                            pendingText="Removing…"
                            confirm={`Remove “${meeting.title}”? The provider meeting will be cancelled too.`}
                          >
                            <Trash2 className="size-3.5" />
                          </SubmitButton>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
