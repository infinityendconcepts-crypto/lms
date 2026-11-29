import Link from "next/link";
import { Clock, LifeBuoy, LockKeyhole, Mail, MessageSquare, Send, ShieldCheck } from "lucide-react";
import { db } from "@/lib/db";
import {
  adminReplySupportTicketAction,
  adminUpdateSupportTicketAction,
} from "@/lib/actions/support";
import { platformUsersWithPermission, requirePlatformAdmin } from "@/lib/platform-access";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { formatDate, timeAgo } from "@/lib/utils";

export const metadata = { title: "Support desk · Platform admin" };
export const dynamic = "force-dynamic";

const STATUSES = ["OPEN", "IN_PROGRESS", "WAITING", "RESOLVED", "CLOSED"];
const PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"];

function statusTone(status: string) {
  if (status === "OPEN") return "sky" as const;
  if (status === "IN_PROGRESS") return "brand" as const;
  if (status === "WAITING") return "amber" as const;
  if (status === "RESOLVED" || status === "CLOSED") return "green" as const;
  return "slate" as const;
}

function priorityTone(priority: string) {
  if (priority === "URGENT") return "red" as const;
  if (priority === "HIGH") return "amber" as const;
  if (priority === "LOW") return "slate" as const;
  return "brand" as const;
}

export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<{ ticket?: string; status?: string; saved?: string; error?: string }>;
}) {
  await requirePlatformAdmin("platform.support.manage");
  const sp = await searchParams;
  const filter = STATUSES.includes(sp.status ?? "") ? sp.status! : "";

  const [tickets, admins, totalCount, openCount] = await Promise.all([
    db.supportTicket.findMany({
      where: filter ? { status: filter } : {},
      orderBy: { updatedAt: "desc" },
      take: 100,
      include: {
        tenant: { select: { name: true, slug: true } },
        requester: { select: { name: true, email: true } },
        assignedTo: { select: { name: true, email: true } },
        messages: {
          orderBy: { createdAt: "asc" },
          include: { author: { select: { name: true } } },
        },
      },
    }),
    platformUsersWithPermission("platform.support.manage"),
    db.supportTicket.count(),
    db.supportTicket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS", "WAITING"] } } }),
  ]);
  const selected = tickets.find((ticket) => ticket.id === sp.ticket) ?? tickets[0] ?? null;

  const banner = sp.error
    ? { tone: "error" as const, message: sp.error.replace(/\+/g, " ") }
    : sp.saved
      ? { tone: "ok" as const, message: "Support ticket updated." }
      : null;

  return (
    <div>
      <PageHeader
        eyebrow="Platform admin"
        title="Support desk"
        subtitle="Triage requests from every workspace, reply to requesters and leave internal notes."
        actions={
          <div className="flex items-center gap-2">
            <Badge tone="brand">{openCount} open</Badge>
            <Badge tone="slate">{totalCount} total</Badge>
          </div>
        }
      />

      {banner && (
        <div
          className={`mb-5 rounded-xl border px-4 py-3 text-sm ${
            banner.tone === "error"
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {banner.message}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        <Link href="/admin/support" className="btn-secondary btn-sm">
          All
        </Link>
        {STATUSES.map((status) => (
          <Link
            key={status}
            href={`/admin/support?status=${status}`}
            className={filter === status ? "btn-primary btn-sm" : "btn-secondary btn-sm"}
          >
            {status.toLowerCase().replace("_", " ")}
          </Link>
        ))}
      </div>

      {tickets.length === 0 ? (
        <EmptyState
          icon={<LifeBuoy className="size-5" />}
          title="No support tickets"
          description="Workspace requests will appear here as soon as they are opened."
        />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[340px_1fr]">
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Queue</h2>
              <span className="text-[11px] text-slate-400">{tickets.length} shown</span>
            </div>
            <ul className="thin-scroll divide-y divide-slate-100">
              {tickets.map((ticket) => (
                <li key={ticket.id}>
                  <Link
                    href={`/admin/support?ticket=${ticket.id}${filter ? `&status=${filter}` : ""}`}
                    className={`block px-4 py-3 transition hover:bg-slate-50 ${
                      selected?.id === ticket.id ? "bg-brand-50/70" : ""
                    }`}
                  >
                    <p className="truncate text-xs font-semibold text-slate-900">{ticket.subject}</p>
                    <p className="mt-1 truncate text-[10px] text-slate-500">{ticket.tenant.name}</p>
                    <p className="mt-1 flex items-center gap-2 text-[10px] text-slate-400">
                      <Badge tone={statusTone(ticket.status)}>{ticket.status.toLowerCase()}</Badge>
                      <Badge tone={priorityTone(ticket.priority)}>{ticket.priority.toLowerCase()}</Badge>
                      {timeAgo(ticket.updatedAt)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          {selected && (
            <div className="space-y-5">
              <section className="card overflow-hidden">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-slate-900">{selected.subject}</h2>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {selected.tenant.name} · opened by {selected.requester.name} (
                      <a href={`mailto:${selected.requester.email}`} className="text-brand-600 hover:underline">
                        {selected.requester.email}
                      </a>
                      ) · {formatDate(selected.createdAt, true)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={statusTone(selected.status)}>{selected.status.toLowerCase()}</Badge>
                    <Badge tone={priorityTone(selected.priority)}>{selected.priority.toLowerCase()}</Badge>
                    {selected.assignedTo && (
                      <Badge tone="brand">Assigned to {selected.assignedTo.name}</Badge>
                    )}
                  </div>
                </div>

                <ul className="thin-scroll max-h-[24rem] space-y-4 overflow-y-auto px-5 py-5">
                  {selected.messages.map((message) => (
                    <li
                      key={message.id}
                      className={`rounded-2xl px-4 py-3 ${
                        message.internal
                          ? "border border-amber-200 bg-amber-50"
                          : message.authorId !== selected.requesterId
                            ? "bg-brand-50/70"
                            : "bg-slate-50"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                          {message.internal ? (
                            <LockKeyhole className="size-3.5 text-amber-600" />
                          ) : message.authorId !== selected.requesterId ? (
                            <ShieldCheck className="size-3.5 text-brand-500" />
                          ) : (
                            <MessageSquare className="size-3.5" />
                          )}
                          {message.internal
                            ? `Internal note · ${message.author.name}`
                            : message.author.name}
                        </p>
                        <span className="text-[10px] text-slate-400">
                          {formatDate(message.createdAt, true)}
                        </span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                        {message.body}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="card p-5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Send className="size-4 text-brand-500" /> Reply to this request
                </h3>
                <p className="mt-1 text-[11px] text-slate-500">
                  Non-internal replies are emailed to the requester and appear in their inbox.
                </p>
                <form action={adminReplySupportTicketAction} className="mt-4 space-y-3">
                  <input type="hidden" name="ticketId" value={selected.id} />
                  <div>
                    <label className="label" htmlFor="admin-support-reply">
                      Message
                    </label>
                    <textarea
                      id="admin-support-reply"
                      name="body"
                      rows={4}
                      required
                      minLength={2}
                      placeholder="Write a reply or an internal note…"
                      className="textarea"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="label" htmlFor="admin-support-status">
                        Status after reply
                      </label>
                      <select
                        id="admin-support-status"
                        name="status"
                        defaultValue={selected.status}
                        className="select"
                      >
                        {STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {status.toLowerCase().replace("_", " ")}
                          </option>
                        ))}
                      </select>
                    </div>
                    <label className="flex items-end gap-2 pb-2 text-xs font-medium text-slate-700">
                      <input
                        name="internal"
                        type="checkbox"
                        className="size-4 rounded border-slate-300 accent-amber-500"
                      />
                      Internal note only
                    </label>
                  </div>
                  <SubmitButton pendingText="Sending…">Send reply</SubmitButton>
                </form>
              </section>

              <section className="card p-5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Mail className="size-4 text-brand-500" /> Ticket settings
                </h3>
                <form action={adminUpdateSupportTicketAction} className="mt-4 grid gap-3 sm:grid-cols-3">
                  <input type="hidden" name="ticketId" value={selected.id} />
                  <div>
                    <label className="label" htmlFor="admin-ticket-status">
                      Status
                    </label>
                    <select
                      id="admin-ticket-status"
                      name="status"
                      defaultValue={selected.status}
                      className="select"
                    >
                      {STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status.toLowerCase().replace("_", " ")}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="admin-ticket-priority">
                      Priority
                    </label>
                    <select
                      id="admin-ticket-priority"
                      name="priority"
                      defaultValue={selected.priority}
                      className="select"
                    >
                      {PRIORITIES.map((priority) => (
                        <option key={priority} value={priority}>
                          {priority.toLowerCase()}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="admin-ticket-assignee">
                      Assigned to
                    </label>
                    <select
                      id="admin-ticket-assignee"
                      name="assignedToId"
                      defaultValue={selected.assignedToId ?? ""}
                      className="select"
                    >
                      <option value="">Unassigned</option>
                      {admins.map((admin) => (
                        <option key={admin.id} value={admin.id}>
                          {admin.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-3 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
                    <p className="flex items-center gap-1.5 text-[10px] text-slate-400">
                      <Clock className="size-3" /> Changes notify the requester by email and in-app.
                    </p>
                    <SubmitButton variant="secondary" pendingText="Saving…">
                      Save settings
                    </SubmitButton>
                  </div>
                </form>
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
