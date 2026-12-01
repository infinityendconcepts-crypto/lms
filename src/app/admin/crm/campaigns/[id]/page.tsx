import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarClock,
  Copy,
  Mail,
  MessageCircle,
  MousePointerClick,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  Users,
  XCircle,
} from "lucide-react";
import { db } from "@/lib/db";
import { ActionNotice } from "@/components/admin/ActionNotice";
import { SubmitButton } from "@/components/SubmitButton";
import { Badge, Card, EmptyState, PageHeader, Progress, Stat, StatusBadge } from "@/components/ui";
import { channelLabel, dateTimeInputValue, stageLabel } from "@/components/admin/crm/CrmFields";
import {
  cancelCrmCampaignAction,
  deleteCrmCampaignAction,
  duplicateCrmCampaignAction,
  refreshCrmAudienceAction,
  retryCrmCampaignAction,
  scheduleCrmCampaignAction,
  sendCrmCampaignAction,
  sendCrmCampaignTestAction,
} from "@/lib/actions/crm";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

function audienceLabel(
  campaign: {
    audience: string;
    audienceValue: string | null;
    segment: { name: string } | null;
  },
  workspaceName?: string | null
) {
  if (campaign.audience === "ALL") return "All contacts";
  if (campaign.audience === "SEGMENT") {
    return `Saved segment · ${campaign.segment?.name ?? campaign.audienceValue ?? "—"}`;
  }
  if (campaign.audience === "STAGE") {
    return `Stage · ${campaign.audienceValue ? stageLabel(campaign.audienceValue) : "—"}`;
  }
  if (campaign.audience === "WORKSPACE") {
    return `Workspace · ${workspaceName ?? campaign.audienceValue ?? "—"}`;
  }
  return `Tag · ${campaign.audienceValue ?? "—"}`;
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  await requirePlatformAdmin("platform.crm.manage");

  const [campaign, statusGroups] = await Promise.all([
    db.crmCampaign.findUnique({
      where: { id },
      include: {
        createdBy: { select: { name: true } },
        segment: { select: { id: true, name: true } },
        template: { select: { id: true, name: true } },
        recipients: {
          orderBy: { createdAt: "asc" },
          take: 500,
          include: {
            contact: { select: { id: true, name: true, email: true } },
          },
        },
        channelMessages: {
          orderBy: { createdAt: "desc" },
          take: 100,
        },
      },
    }),
    db.crmCampaignRecipient.groupBy({
      by: ["status"],
      where: { campaignId: id },
      _count: { _all: true },
    }),
  ]);

  if (!campaign) notFound();

  const workspace =
    campaign.audience === "WORKSPACE" && campaign.audienceValue
      ? await db.tenant.findUnique({
          where: { id: campaign.audienceValue },
          select: { name: true },
        })
      : null;

  const statusCounts = Object.fromEntries(
    statusGroups.map((group) => [group.status, group._count._all])
  );
  const total = campaign.totalCount || Object.values(statusCounts).reduce((sum, count) => sum + count, 0);
  const sent = statusCounts.SENT ?? 0;
  const pending = statusCounts.PENDING ?? 0;
  const failed = statusCounts.FAILED ?? 0;
  const skipped = statusCounts.SKIPPED ?? 0;
  const openRate = total > 0 ? Math.round((campaign.openedCount / total) * 100) : 0;
  const clickRate = total > 0 ? Math.round((campaign.clickedCount / total) * 100) : 0;
  const sentPercent = total > 0 ? Math.round((sent / total) * 100) : 0;
  const editable =
    campaign.status !== "SENT" &&
    campaign.status !== "SENDING" &&
    campaign.status !== "CANCELED";
  const canSend = campaign.status === "DRAFT" || campaign.status === "SCHEDULED";
  const canCancel = campaign.status !== "SENT" && campaign.status !== "CANCELED";

  return (
    <div>
      <ActionNotice saved={sp.saved} error={sp.error} />

      <Link href="/admin/crm?tab=campaigns" className="btn-ghost btn-sm mb-4 -ml-1">
        <ArrowLeft className="size-3.5" /> Back to campaigns
      </Link>

      <PageHeader
        eyebrow="CRM campaign"
        title={campaign.name}
        subtitle={
          <>
            {channelLabel(campaign.channel)} · {audienceLabel(campaign, workspace?.name)} ·{" "}
            {campaign.createdBy?.name ?? "—"}
            {campaign.scheduledAt ? ` · scheduled ${formatDate(campaign.scheduledAt, true)}` : ""}
            {campaign.sentAt ? ` · finished ${formatDate(campaign.sentAt, true)}` : ""}
          </>
        }
        actions={
          <>
            <StatusBadge status={campaign.status} />
            <Badge tone="sky">{channelLabel(campaign.channel)}</Badge>
            {campaign.template && <Badge tone="slate">{campaign.template.name}</Badge>}
            {canSend && (
              <form action={sendCrmCampaignAction}>
                <input type="hidden" name="campaignId" value={campaign.id} />
                <SubmitButton
                  className="btn-sm"
                  pendingText="Sending…"
                  confirm={`Send “${campaign.name}” now?`}
                >
                  <Send className="size-3.5" /> Send now
                </SubmitButton>
              </form>
            )}
            {campaign.failedCount > 0 && campaign.status !== "SENDING" && (
              <form action={retryCrmCampaignAction}>
                <input type="hidden" name="campaignId" value={campaign.id} />
                <SubmitButton variant="secondary" className="btn-sm" pendingText="Retrying…">
                  <RotateCcw className="size-3.5" /> Retry failed
                </SubmitButton>
              </form>
            )}
            <form action={duplicateCrmCampaignAction}>
              <input type="hidden" name="campaignId" value={campaign.id} />
              <SubmitButton variant="ghost" className="btn-sm" pendingText="…">
                <Copy className="size-3.5" /> Duplicate
              </SubmitButton>
            </form>
            {canCancel && (
              <form action={cancelCrmCampaignAction}>
                <input type="hidden" name="campaignId" value={campaign.id} />
                <SubmitButton
                  variant="ghost"
                  className="btn-sm text-amber-600"
                  confirm={`Cancel “${campaign.name}”?`}
                  pendingText="…"
                >
                  <XCircle className="size-3.5" /> Cancel
                </SubmitButton>
              </form>
            )}
            {campaign.status !== "SENDING" && (
              <form action={deleteCrmCampaignAction}>
                <input type="hidden" name="campaignId" value={campaign.id} />
                <SubmitButton
                  variant="ghost"
                  className="btn-sm px-1.5 text-rose-500"
                  confirm={`Delete campaign “${campaign.name}”?`}
                  pendingText="…"
                >
                  <Trash2 className="size-3.5" />
                </SubmitButton>
              </form>
            )}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Recipients"
          value={total}
          hint={`${sent} sent · ${pending} pending${skipped ? ` · ${skipped} skipped` : ""}`}
          icon={<Users className="size-4" />}
        />
        <Stat
          label="Delivery"
          value={`${sentPercent}%`}
          hint={`${failed} failed`}
          icon={<Send className="size-4" />}
        />
        <Stat
          label="Opens"
          value={campaign.openedCount}
          hint={`${openRate}% open rate`}
          icon={<Mail className="size-4" />}
        />
        <Stat
          label="Clicks"
          value={campaign.clickedCount}
          hint={`${clickRate}% click rate · ${campaign.unsubscribedCount} unsubscribed`}
          icon={<MousePointerClick className="size-4" />}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
              <h2 className="text-xs font-bold text-slate-800">Campaign content</h2>
              <Badge tone="slate">{campaign.body.length} characters</Badge>
            </div>
            <div className="space-y-3 p-5">
              {campaign.channel === "EMAIL" && (
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Subject
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-800">
                    {campaign.subject || "—"}
                  </p>
                </div>
              )}
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Message
                </p>
                <p className="mt-1 whitespace-pre-line text-[12px] leading-6 text-slate-600">
                  {campaign.body}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-500">
                <p>
                  <span className="font-semibold text-slate-700">Audience:</span>{" "}
                  {audienceLabel(campaign, workspace?.name)}
                </p>
                {campaign.segment && (
                  <p className="mt-1">
                    <span className="font-semibold text-slate-700">Segment:</span>{" "}
                    {campaign.segment.name}
                  </p>
                )}
                <p className="mt-1">
                  <span className="font-semibold text-slate-700">Merge fields:</span>{" "}
                  {"{{name}}"}, {"{{first_name}}"}, {"{{email}}"}, {"{{company}}"}
                </p>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
                  <span>Delivery progress</span>
                  <span>{sentPercent}%</span>
                </div>
                <Progress value={sentPercent} />
              </div>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
              <h2 className="text-xs font-bold text-slate-800">Recipients</h2>
              <Badge tone="slate">{campaign.recipients.length} shown</Badge>
            </div>
            {campaign.recipients.length === 0 ? (
              <EmptyState
                icon={<Users className="size-5" />}
                title="No recipients queued"
                description="Refresh the audience or send the campaign to build the recipient list."
              />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Recipient</th>
                      <th>Status</th>
                      <th>Sent</th>
                      <th>Opens</th>
                      <th>Clicks</th>
                      <th>Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {campaign.recipients.map((recipient) => (
                      <tr key={recipient.id}>
                        <td>
                          {recipient.contact ? (
                            <Link
                              href={`/admin/crm/contacts/${recipient.contact.id}`}
                              className="text-[11px] font-semibold text-slate-800 hover:text-brand-600"
                            >
                              {recipient.name}
                            </Link>
                          ) : (
                            <span className="text-[11px] font-semibold text-slate-800">
                              {recipient.name}
                            </span>
                          )}
                          <p className="text-[10px] text-slate-400">{recipient.address}</p>
                        </td>
                        <td>
                          <StatusBadge status={recipient.status} />
                        </td>
                        <td className="text-[11px] text-slate-500">
                          {formatDate(recipient.sentAt, true)}
                        </td>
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

          {campaign.channelMessages.length > 0 && (
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
                <h2 className="text-xs font-bold text-slate-800">Delivery log</h2>
                <Badge tone="slate">{campaign.channelMessages.length} messages</Badge>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Channel</th>
                      <th>Provider</th>
                      <th>To</th>
                      <th>Status</th>
                      <th>Sent</th>
                      <th>Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {campaign.channelMessages.map((message) => (
                      <tr key={message.id}>
                        <td className="text-[11px] text-slate-600">{message.channel}</td>
                        <td className="text-[11px] text-slate-600">{message.provider}</td>
                        <td className="text-[11px] text-slate-600">{message.to}</td>
                        <td>
                          <StatusBadge status={message.status} />
                        </td>
                        <td className="text-[11px] text-slate-500">
                          {formatDate(message.sentAt, true)}
                        </td>
                        <td className="max-w-56 truncate text-[10px] text-rose-500">
                          {message.error ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-3.5">
              <h2 className="text-xs font-bold text-slate-800">Test send</h2>
            </div>
            <form action={sendCrmCampaignTestAction} className="space-y-3 p-5">
              <input type="hidden" name="campaignId" value={campaign.id} />
              <div>
                <label className="label" htmlFor="campaign-test-to">
                  Send a test {channelLabel(campaign.channel).toLowerCase()} to
                </label>
                <input
                  id="campaign-test-to"
                  name="to"
                  className="input"
                  placeholder={
                    campaign.channel === "EMAIL" ? "you@example.com" : "+27 82 000 0000"
                  }
                  required
                  maxLength={200}
                />
              </div>
              <p className="text-[10px] text-slate-400">
                Test sends use sample merge values and are not counted as campaign recipients.
              </p>
              <SubmitButton pendingText="Sending…">Send test</SubmitButton>
            </form>
          </Card>

          {editable && (
            <Card className="overflow-hidden">
              <div className="border-b border-slate-100 px-5 py-3.5">
                <h2 className="text-xs font-bold text-slate-800">Schedule</h2>
              </div>
              <form action={scheduleCrmCampaignAction} className="space-y-3 p-5">
                <input type="hidden" name="campaignId" value={campaign.id} />
                <div>
                  <label className="label" htmlFor="campaign-schedule">
                    Send at
                  </label>
                  <input
                    id="campaign-schedule"
                    name="scheduledAt"
                    type="datetime-local"
                    className="input"
                    defaultValue={dateTimeInputValue(campaign.scheduledAt)}
                    required
                  />
                </div>
                <SubmitButton pendingText="Scheduling…">
                  <CalendarClock className="size-3.5" /> Schedule campaign
                </SubmitButton>
              </form>
            </Card>
          )}

          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-3.5">
              <h2 className="text-xs font-bold text-slate-800">Audience tools</h2>
            </div>
            <div className="space-y-3 p-5">
              {editable && (
                <form action={refreshCrmAudienceAction}>
                  <input type="hidden" name="campaignId" value={campaign.id} />
                  <SubmitButton variant="secondary" className="w-full" pendingText="Refreshing…">
                    <RefreshCw className="size-3.5" /> Refresh audience
                  </SubmitButton>
                </form>
              )}
              <p className="text-[10px] leading-4 text-slate-400">
                Refreshing rebuilds pending recipients from the current audience and consent
                rules. Already-sent recipients stay in place.
              </p>
              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                <Link href="/admin/crm?tab=contacts" className="btn-ghost btn-sm">
                  <MessageCircle className="size-3.5" /> Manage contacts
                </Link>
                <Link href="/admin/crm?tab=segments" className="btn-ghost btn-sm">
                  <Users className="size-3.5" /> Saved segments
                </Link>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
