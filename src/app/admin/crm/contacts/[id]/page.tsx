import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  Mail,
  MessageCircle,
  MousePointerClick,
  Phone,
  Send,
  Trash2,
  UserRound,
} from "lucide-react";
import { db } from "@/lib/db";
import { ActionNotice } from "@/components/admin/ActionNotice";
import { SubmitButton } from "@/components/SubmitButton";
import { Badge, Card, EmptyState, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { ContactFields, channelLabel } from "@/components/admin/crm/CrmFields";
import {
  addCrmActivityAction,
  deleteCrmContactAction,
  updateCrmContactAction,
} from "@/lib/actions/crm";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { parseTags } from "@/lib/crm";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

const ACTIVITY_TONES: Record<string, "slate" | "green" | "amber" | "red" | "brand" | "sky"> = {
  NOTE: "amber",
  CAMPAIGN: "brand",
  STAGE: "sky",
  CONSENT: "slate",
  IMPORT: "slate",
  UNSUBSCRIBE: "red",
};

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  await requirePlatformAdmin("platform.crm.manage");

  const contact = await db.crmContact.findUnique({
    where: { id },
    include: {
      tenant: { select: { id: true, name: true, slug: true } },
      createdBy: { select: { name: true } },
      activities: {
        orderBy: { createdAt: "desc" },
        take: 100,
        include: {
          actor: { select: { name: true } },
          campaign: { select: { id: true, name: true } },
        },
      },
      campaignRecipients: {
        orderBy: { createdAt: "desc" },
        take: 100,
        include: {
          campaign: { select: { id: true, name: true, channel: true, status: true } },
        },
      },
    },
  });

  if (!contact) notFound();

  const sent = contact.campaignRecipients.filter((recipient) => recipient.status === "SENT");
  const opens = contact.campaignRecipients.reduce((sum, recipient) => sum + recipient.openCount, 0);
  const clicks = contact.campaignRecipients.reduce((sum, recipient) => sum + recipient.clickCount, 0);
  const optedInChannels = [
    contact.consentEmail,
    contact.consentSms,
    contact.consentWhatsapp,
  ].filter(Boolean).length;

  return (
    <div>
      <ActionNotice saved={sp.saved} error={sp.error} />

      <Link href="/admin/crm?tab=contacts" className="btn-ghost btn-sm mb-4 -ml-1">
        <ArrowLeft className="size-3.5" /> Back to contacts
      </Link>

      <PageHeader
        eyebrow="CRM contact"
        title={contact.name}
        subtitle={
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            {contact.email && (
              <span className="inline-flex items-center gap-1">
                <Mail className="size-3.5" /> {contact.email}
              </span>
            )}
            {contact.phone && (
              <span className="inline-flex items-center gap-1">
                <Phone className="size-3.5" /> {contact.phone}
              </span>
            )}
            {contact.company && (
              <span className="inline-flex items-center gap-1">
                <Building2 className="size-3.5" /> {contact.company}
              </span>
            )}
          </span>
        }
        actions={
          <>
            <StatusBadge status={contact.stage} />
            {contact.unsubscribedAt ? (
              <Badge tone="red">Unsubscribed</Badge>
            ) : optedInChannels > 0 ? (
              <Badge tone="green">
                {optedInChannels} channel{optedInChannels === 1 ? "" : "s"} opted in
              </Badge>
            ) : (
              <Badge tone="amber">No marketing consent</Badge>
            )}
            <form action={deleteCrmContactAction}>
              <input type="hidden" name="contactId" value={contact.id} />
              <SubmitButton
                variant="ghost"
                className="btn-sm px-1.5 text-rose-500"
                confirm={`Delete contact ${contact.name}? This also removes their activity history.`}
                pendingText="…"
              >
                <Trash2 className="size-3.5" />
              </SubmitButton>
            </form>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Campaigns sent" value={sent.length} hint="Delivered campaign messages" icon={<Send className="size-4" />} />
        <Stat label="Opens" value={opens} hint="Tracked email opens" icon={<Mail className="size-4" />} />
        <Stat label="Clicks" value={clicks} hint="Tracked link clicks" icon={<MousePointerClick className="size-4" />} />
        <Stat
          label="Last contacted"
          value={formatDate(contact.lastContactedAt)}
          hint={contact.tenant?.name ?? "No workspace linked"}
          icon={<CalendarClock className="size-4" />}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1.15fr]">
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
              <h2 className="text-xs font-bold text-slate-800">Profile</h2>
              <Badge tone="slate">{contact.source.replaceAll("_", " ").toLowerCase()}</Badge>
            </div>
            <dl className="divide-y divide-slate-100 text-sm">
              {[
                ["Role", contact.jobTitle ?? "—"],
                ["Workspace", contact.tenant?.name ?? "—"],
                ["Tags", parseTags(contact.tags).map((tag) => `#${tag}`).join(" ") || "—"],
                ["Email consent", contact.consentEmail ? "Yes" : "No"],
                ["SMS consent", contact.consentSms ? "Yes" : "No"],
                ["WhatsApp consent", contact.consentWhatsapp ? "Yes" : "No"],
                ["Unsubscribed", contact.unsubscribedAt ? formatDate(contact.unsubscribedAt, true) : "No"],
                ["Created", formatDate(contact.createdAt, true)],
                ["Added by", contact.createdBy?.name ?? "—"],
              ].map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-4 px-5 py-2.5">
                  <dt className="text-[11px] font-medium text-slate-500">{label}</dt>
                  <dd className="max-w-[60%] text-right text-[11px] text-slate-800">{value}</dd>
                </div>
              ))}
            </dl>
            {contact.notes && (
              <div className="border-t border-slate-100 px-5 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Notes</p>
                <p className="mt-1 whitespace-pre-line text-[11px] leading-5 text-slate-600">
                  {contact.notes}
                </p>
              </div>
            )}
          </Card>

          <details className="card overflow-hidden" open>
            <summary className="flex cursor-pointer list-none items-center gap-2 border-b border-slate-100 px-5 py-3.5 text-xs font-bold text-slate-800 [&::-webkit-details-marker]:hidden">
              <UserRound className="size-4 text-brand-500" /> Edit contact
            </summary>
            <form
              action={updateCrmContactAction}
              className="grid gap-3 bg-slate-50/60 p-5 sm:grid-cols-2"
            >
              <input type="hidden" name="contactId" value={contact.id} />
              <input type="hidden" name="returnTo" value={`/admin/crm/contacts/${contact.id}`} />
              <ContactFields contact={contact} prefix={`edit-${contact.id}`} />
              <div className="sm:col-span-2">
                <SubmitButton pendingText="Saving…">Save contact</SubmitButton>
              </div>
            </form>
          </details>
        </div>

        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-3.5">
              <h2 className="text-xs font-bold text-slate-800">Add a note</h2>
            </div>
            <form action={addCrmActivityAction} className="space-y-3 p-5">
              <input type="hidden" name="contactId" value={contact.id} />
              <div>
                <label className="label" htmlFor="activity-summary">
                  Summary
                </label>
                <input
                  id="activity-summary"
                  name="summary"
                  className="input"
                  placeholder="Called about the new course bundle"
                  required
                  maxLength={300}
                />
              </div>
              <div>
                <label className="label" htmlFor="activity-detail">
                  Detail
                </label>
                <textarea
                  id="activity-detail"
                  name="detail"
                  rows={3}
                  className="textarea text-[12px]"
                  placeholder="Optional context for the team"
                  maxLength={4000}
                />
              </div>
              <SubmitButton pendingText="Adding note…">Add note</SubmitButton>
            </form>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
              <h2 className="text-xs font-bold text-slate-800">Activity</h2>
              <Badge tone="slate">{contact.activities.length} events</Badge>
            </div>
            {contact.activities.length === 0 ? (
              <EmptyState
                icon={<MessageCircle className="size-5" />}
                title="No activity yet"
                description="Notes, campaign sends and stage changes appear here."
              />
            ) : (
              <ol className="divide-y divide-slate-100">
                {contact.activities.map((activity) => (
                  <li key={activity.id} className="px-5 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={ACTIVITY_TONES[activity.type] ?? "slate"}>
                        {activity.type.replaceAll("_", " ").toLowerCase()}
                      </Badge>
                      <p className="text-[11px] font-semibold text-slate-800">{activity.summary}</p>
                      <span className="ml-auto text-[10px] text-slate-400">
                        {formatDate(activity.createdAt, true)}
                      </span>
                    </div>
                    {activity.detail && (
                      <p className="mt-1 whitespace-pre-line text-[11px] leading-5 text-slate-600">
                        {activity.detail}
                      </p>
                    )}
                    <p className="mt-1 text-[10px] text-slate-400">
                      {activity.actor?.name ?? "System"}
                      {activity.campaign ? (
                        <>
                          {" · "}
                          <Link
                            href={`/admin/crm/campaigns/${activity.campaign.id}`}
                            className="font-semibold text-slate-500 hover:text-brand-600"
                          >
                            {activity.campaign.name}
                          </Link>
                        </>
                      ) : null}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>

      <Card className="mt-4 overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <h2 className="text-xs font-bold text-slate-800">Campaign history</h2>
          <Badge tone="slate">{contact.campaignRecipients.length} messages</Badge>
        </div>
        {contact.campaignRecipients.length === 0 ? (
          <EmptyState
            icon={<Send className="size-5" />}
            title="No campaign messages yet"
            description="Campaign delivery and engagement appears here."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Campaign</th>
                  <th>Channel</th>
                  <th>Status</th>
                  <th>Sent</th>
                  <th>Opens</th>
                  <th>Clicks</th>
                  <th>Error</th>
                </tr>
              </thead>
              <tbody>
                {contact.campaignRecipients.map((recipient) => (
                  <tr key={recipient.id}>
                    <td>
                      <Link
                        href={`/admin/crm/campaigns/${recipient.campaign.id}`}
                        className="text-[11px] font-semibold text-slate-800 hover:text-brand-600"
                      >
                        {recipient.campaign.name}
                      </Link>
                    </td>
                    <td className="text-[11px] text-slate-600">
                      {channelLabel(recipient.campaign.channel)}
                    </td>
                    <td>
                      <StatusBadge status={recipient.status} />
                    </td>
                    <td className="text-[11px] text-slate-500">{formatDate(recipient.sentAt, true)}</td>
                    <td className="text-[11px] text-slate-500">{recipient.openCount}</td>
                    <td className="text-[11px] text-slate-500">{recipient.clickCount}</td>
                    <td className="max-w-56 truncate text-[10px] text-rose-500">
                      {recipient.error ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
