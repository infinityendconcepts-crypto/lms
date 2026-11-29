import {
  CheckCircle2,
  Clock,
  LifeBuoy,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
} from "lucide-react";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant";
import {
  createSupportTicketAction,
  replySupportTicketAction,
  setOwnSupportTicketStatusAction,
} from "@/lib/actions/support";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { formatDate, timeAgo } from "@/lib/utils";

export const metadata = { title: "Support" };
export const dynamic = "force-dynamic";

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

export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<{ ticket?: string; created?: string; saved?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireTenant();

  const tickets = await db.supportTicket.findMany({
    where: { tenantId: ctx.tenant.id },
    orderBy: { updatedAt: "desc" },
    include: {
      requester: { select: { name: true, email: true } },
      assignedTo: { select: { name: true } },
      messages: {
        orderBy: { createdAt: "asc" },
        include: { author: { select: { name: true, isSuperAdmin: true } } },
      },
    },
  });
  const selected = tickets.find((ticket) => ticket.id === sp.ticket) ?? tickets[0] ?? null;

  const banner = sp.error
    ? { tone: "error" as const, message: sp.error.replace(/\+/g, " ") }
    : sp.created
      ? { tone: "ok" as const, message: "Support ticket sent to the platform team." }
      : sp.saved
        ? { tone: "ok" as const, message: "Your support request was updated." }
        : null;

  return (
    <div>
      <PageHeader
        eyebrow="Workspace"
        title="Support"
        subtitle="Ask the Nkanyezi platform team for help. Replies arrive here and by email."
        actions={
          <details className="group relative">
            <summary className="btn-primary btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              <Plus className="size-3.5" /> New request
            </summary>
            <form
              action={createSupportTicketAction}
              className="card-pad absolute right-0 z-20 mt-2 w-[min(34rem,calc(100vw-2rem))] space-y-3 shadow-xl"
            >
              <div>
                <h2 className="text-sm font-bold text-slate-900">Open a support request</h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Include what you expected and what happened instead.
                </p>
              </div>
              <div>
                <label className="label" htmlFor="support-subject">
                  Subject
                </label>
                <input
                  id="support-subject"
                  name="subject"
                  required
                  minLength={4}
                  maxLength={160}
                  placeholder="Learners cannot upload assignments"
                  className="input"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="support-category">
                    Category
                  </label>
                  <select id="support-category" name="category" className="select">
                    <option value="GENERAL">General</option>
                    <option value="TECHNICAL">Technical</option>
                    <option value="BILLING">Billing</option>
                    <option value="ACCOUNT">Account</option>
                    <option value="COURSE">Course</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="support-priority">
                    Priority
                  </label>
                  <select id="support-priority" name="priority" className="select">
                    <option value="NORMAL">Normal</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label" htmlFor="support-body">
                  Message
                </label>
                <textarea
                  id="support-body"
                  name="body"
                  rows={5}
                  required
                  minLength={4}
                  placeholder="Describe the issue and any steps you have already tried…"
                  className="textarea"
                />
              </div>
              <SubmitButton pendingText="Sending…">Send request</SubmitButton>
            </form>
          </details>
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

      {tickets.length === 0 ? (
        <EmptyState
          icon={<LifeBuoy className="size-5" />}
          title="No support requests yet"
          description="Open a request and the platform team will reply here and by email."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Requests</h2>
              <span className="text-[11px] text-slate-400">{tickets.length} total</span>
            </div>
            <ul className="thin-scroll divide-y divide-slate-100">
              {tickets.map((ticket) => (
                <li key={ticket.id}>
                  <a
                    href={`/dashboard/support?ticket=${ticket.id}`}
                    className={`block px-4 py-3 transition hover:bg-slate-50 ${
                      selected?.id === ticket.id ? "bg-brand-50/70" : ""
                    }`}
                  >
                    <p className="truncate text-xs font-semibold text-slate-900">{ticket.subject}</p>
                    <p className="mt-1 flex items-center gap-2 text-[10px] text-slate-400">
                      <Badge tone={statusTone(ticket.status)}>{ticket.status.toLowerCase()}</Badge>
                      {timeAgo(ticket.updatedAt)}
                    </p>
                  </a>
                </li>
              ))}
            </ul>
          </section>

          {selected && (
            <section className="card overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900">{selected.subject}</h2>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Opened by {selected.requester.name} · {formatDate(selected.createdAt, true)}
                    {selected.assignedTo ? ` · Assigned to ${selected.assignedTo.name}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={statusTone(selected.status)}>{selected.status.toLowerCase()}</Badge>
                  <Badge tone={priorityTone(selected.priority)}>{selected.priority.toLowerCase()}</Badge>
                  <form action={setOwnSupportTicketStatusAction}>
                    <input type="hidden" name="ticketId" value={selected.id} />
                    <input
                      type="hidden"
                      name="status"
                      value={selected.status === "CLOSED" ? "OPEN" : "CLOSED"}
                    />
                    <SubmitButton
                      variant="ghost"
                      className="btn-sm"
                      pendingText="…"
                      confirm={
                        selected.status === "CLOSED"
                          ? "Reopen this support request?"
                          : "Close this support request?"
                      }
                    >
                      {selected.status === "CLOSED" ? (
                        <span className="flex items-center gap-1.5">
                          <RotateCcw className="size-3.5" /> Reopen
                        </span>
                      ) : (
                        <span className="flex items-center gap-1.5">
                          <CheckCircle2 className="size-3.5" /> Close
                        </span>
                      )}
                    </SubmitButton>
                  </form>
                </div>
              </div>

              <ul className="thin-scroll max-h-[28rem] space-y-4 overflow-y-auto px-5 py-5">
                {selected.messages
                  .filter((message) => !message.internal)
                  .map((message) => {
                    const fromPlatform = message.author.isSuperAdmin;
                    return (
                      <li
                        key={message.id}
                        className={`rounded-2xl px-4 py-3 ${
                          fromPlatform ? "bg-brand-50/70" : "bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                            {fromPlatform ? <LifeBuoy className="size-3.5 text-brand-500" /> : <MessageSquare className="size-3.5" />}
                            {fromPlatform ? "Nkanyezi support" : message.author.name}
                          </p>
                          <span className="text-[10px] text-slate-400">
                            {formatDate(message.createdAt, true)}
                          </span>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                          {message.body}
                        </p>
                      </li>
                    );
                  })}
              </ul>

              {selected.status !== "CLOSED" && (
                <form action={replySupportTicketAction} className="border-t border-slate-100 p-5">
                  <input type="hidden" name="ticketId" value={selected.id} />
                  <label className="label" htmlFor="support-reply">
                    Reply
                  </label>
                  <textarea
                    id="support-reply"
                    name="body"
                    rows={3}
                    required
                    minLength={2}
                    placeholder="Add more information or respond to support…"
                    className="textarea"
                  />
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <p className="flex items-center gap-1.5 text-[10px] text-slate-400">
                      <Clock className="size-3" /> The platform team is emailed on every reply.
                    </p>
                    <SubmitButton pendingText="Sending…">
                      <Send className="size-3.5" /> Send reply
                    </SubmitButton>
                  </div>
                </form>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
