import Link from "next/link";
import {
  CalendarClock,
  Copy,
  Megaphone,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import type { CrmCampaign } from "@prisma/client";
import { Badge, EmptyState, Stat, StatusBadge } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import {
  cancelCrmCampaignAction,
  createCrmCampaignAction,
  deleteCrmCampaignAction,
  duplicateCrmCampaignAction,
  refreshCrmAudienceAction,
  retryCrmCampaignAction,
  scheduleCrmCampaignAction,
  sendCrmCampaignAction,
  sendCrmCampaignTestAction,
  updateCrmCampaignAction,
} from "@/lib/actions/crm";
import { formatDate } from "@/lib/utils";
import {
  CampaignFields,
  channelLabel,
  dateTimeInputValue,
  stageLabel,
} from "@/components/admin/crm/CrmFields";

type CampaignRow = CrmCampaign & {
  createdBy: { name: string } | null;
  segment: { id: string; name: string } | null;
  template: { id: string; name: string } | null;
  _count: { recipients: number };
};

function audienceLabel(
  campaign: CampaignRow,
  tenants: { id: string; name: string }[]
) {
  if (campaign.audience === "ALL") return "All contacts";
  if (campaign.audience === "SEGMENT") {
    return `Segment · ${campaign.segment?.name ?? campaign.segmentId ?? "—"}`;
  }
  if (campaign.audience === "STAGE") {
    return `Stage · ${campaign.audienceValue ? stageLabel(campaign.audienceValue) : "—"}`;
  }
  if (campaign.audience === "WORKSPACE") {
    const tenant = tenants.find((entry) => entry.id === campaign.audienceValue);
    return `Workspace · ${tenant?.name ?? campaign.audienceValue ?? "—"}`;
  }
  return `Tag · ${campaign.audienceValue ?? "—"}`;
}

export function CampaignsPanel({
  campaigns,
  segments,
  tenants,
  tags,
  templates,
  smsReady,
  whatsappReady,
  sentCount,
  scheduledCount,
}: {
  campaigns: CampaignRow[];
  segments: { id: string; name: string }[];
  tenants: { id: string; name: string }[];
  tags: string[];
  templates: { id: string; name: string; channel: string; subject: string; body: string }[];
  smsReady: boolean;
  whatsappReady: boolean;
  sentCount: number;
  scheduledCount: number;
}) {
  const recipientTotal = campaigns.reduce((sum, campaign) => sum + campaign.totalCount, 0);
  const openTotal = campaigns.reduce((sum, campaign) => sum + campaign.openedCount, 0);
  const clickTotal = campaigns.reduce((sum, campaign) => sum + campaign.clickedCount, 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Campaigns" value={campaigns.length} hint="All statuses" icon={<Megaphone className="size-4" />} />
        <Stat label="Scheduled" value={scheduledCount} hint="Waiting for their send time" icon={<CalendarClock className="size-4" />} />
        <Stat label="Sent" value={sentCount} hint={`${recipientTotal} queued recipients`} icon={<Send className="size-4" />} />
        <Stat
          label="Engagement"
          value={`${openTotal} open${openTotal === 1 ? "" : "s"}`}
          hint={`${clickTotal} click${clickTotal === 1 ? "" : "s"} tracked`}
          icon={<RefreshCw className="size-4" />}
        />
      </div>

      {(!smsReady || !whatsappReady) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[11px] text-amber-800">
          {!smsReady && (
            <span>
              SMS is not connected.{" "}
              <Link href="/admin/settings?tab=sms" className="font-semibold underline">
                Configure SMS →
              </Link>
            </span>
          )}
          {!whatsappReady && (
            <span>
              WhatsApp is not connected.{" "}
              <Link href="/admin/settings?tab=whatsapp" className="font-semibold underline">
                Configure WhatsApp →
              </Link>
            </span>
          )}
        </div>
      )}

      <details className="card overflow-hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <Plus className="size-4 text-brand-500" /> New campaign
          </span>
          <Badge tone="brand">Draft or schedule</Badge>
        </summary>
        <form
          action={createCrmCampaignAction}
          className="grid gap-3 border-t border-slate-100 bg-slate-50/60 p-5 sm:grid-cols-2"
        >
          <CampaignFields
            prefix="new-campaign"
            segments={segments}
            tenants={tenants}
            tags={tags}
            templates={templates}
          />
          <div className="sm:col-span-2">
            <SubmitButton pendingText="Creating campaign…">Create campaign</SubmitButton>
          </div>
        </form>
      </details>

      <section className="card">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <h3 className="text-xs font-bold text-slate-800">Campaigns</h3>
          <Badge tone="slate">{campaigns.length} total</Badge>
        </div>
        {campaigns.length === 0 ? (
          <EmptyState
            icon={<Send className="size-5" />}
            title="No campaigns yet"
            description="Create a campaign to email, text or WhatsApp your contacts."
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {campaigns.map((campaign) => {
              const editable =
                campaign.status !== "SENT" &&
                campaign.status !== "SENDING" &&
                campaign.status !== "CANCELED";
              const canSend = campaign.status === "DRAFT" || campaign.status === "SCHEDULED";
              const canCancel =
                campaign.status !== "SENT" && campaign.status !== "CANCELED";

              return (
                <div key={campaign.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/admin/crm/campaigns/${campaign.id}`}
                          className="text-sm font-bold text-slate-900 hover:text-brand-600"
                        >
                          {campaign.name}
                        </Link>
                        <StatusBadge status={campaign.status} />
                        <Badge tone="sky">{channelLabel(campaign.channel)}</Badge>
                        {campaign.template && (
                          <Badge tone="slate">{campaign.template.name}</Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {audienceLabel(campaign, tenants)} · created by{" "}
                        {campaign.createdBy?.name ?? "—"} · {formatDate(campaign.createdAt, true)}
                        {campaign.scheduledAt
                          ? ` · scheduled ${formatDate(campaign.scheduledAt, true)}`
                          : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-slate-900">
                        {campaign.status === "SENT"
                          ? `${campaign.sentCount} sent`
                          : campaign.status === "SENDING"
                            ? `Sending… ${campaign.sentCount}/${campaign.totalCount || campaign._count.recipients}`
                            : campaign.status === "SCHEDULED"
                              ? `${campaign._count.recipients} queued`
                              : `${campaign._count.recipients} prepared`}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {campaign.openedCount} opens · {campaign.clickedCount} clicks
                      </p>
                      {campaign.failedCount > 0 && (
                        <p className="text-[10px] text-rose-500">
                          {campaign.failedCount} failed
                        </p>
                      )}
                      {campaign.unsubscribedCount > 0 && (
                        <p className="text-[10px] text-amber-600">
                          {campaign.unsubscribedCount} unsubscribed
                        </p>
                      )}
                      {campaign.sentAt && (
                        <p className="text-[10px] text-slate-400">
                          {formatDate(campaign.sentAt, true)}
                        </p>
                      )}
                    </div>
                  </div>

                  <p className="mt-2 whitespace-pre-line rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-5 text-slate-600">
                    {campaign.subject && campaign.channel === "EMAIL" && (
                      <span className="mb-1 block font-semibold text-slate-700">
                        {campaign.subject}
                      </span>
                    )}
                    {campaign.body.length > 280 ? `${campaign.body.slice(0, 280)}…` : campaign.body}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-2">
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
                        <SubmitButton
                          variant="secondary"
                          className="btn-sm"
                          pendingText="Retrying…"
                          confirm={`Retry ${campaign.failedCount} failed recipient(s)?`}
                        >
                          <RotateCcw className="size-3.5" /> Retry failed
                        </SubmitButton>
                      </form>
                    )}

                    {editable && (
                      <form action={refreshCrmAudienceAction}>
                        <input type="hidden" name="campaignId" value={campaign.id} />
                        <SubmitButton variant="ghost" className="btn-sm" pendingText="Refreshing…">
                          <RefreshCw className="size-3.5" /> Refresh audience
                        </SubmitButton>
                      </form>
                    )}

                    <details className="relative">
                      <summary className="btn-ghost btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                        Test send
                      </summary>
                      <form
                        action={sendCrmCampaignTestAction}
                        className="absolute right-0 z-20 mt-2 w-72 space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
                      >
                        <input type="hidden" name="campaignId" value={campaign.id} />
                        <label className="label" htmlFor={`test-${campaign.id}`}>
                          Send a test {channelLabel(campaign.channel).toLowerCase()} to
                        </label>
                        <input
                          id={`test-${campaign.id}`}
                          name="to"
                          className="input"
                          placeholder={
                            campaign.channel === "EMAIL" ? "you@example.com" : "+27 82 000 0000"
                          }
                          required
                          maxLength={200}
                        />
                        <SubmitButton className="w-full" pendingText="Sending…">
                          Send test
                        </SubmitButton>
                      </form>
                    </details>

                    {editable && (
                      <details className="relative">
                        <summary className="btn-ghost btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                          <CalendarClock className="size-3.5" /> Schedule
                        </summary>
                        <form
                          action={scheduleCrmCampaignAction}
                          className="absolute right-0 z-20 mt-2 w-72 space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
                        >
                          <input type="hidden" name="campaignId" value={campaign.id} />
                          <label className="label" htmlFor={`schedule-${campaign.id}`}>
                            Send at
                          </label>
                          <input
                            id={`schedule-${campaign.id}`}
                            name="scheduledAt"
                            type="datetime-local"
                            className="input"
                            defaultValue={dateTimeInputValue(campaign.scheduledAt)}
                            required
                          />
                          <SubmitButton className="w-full" pendingText="Scheduling…">
                            Schedule campaign
                          </SubmitButton>
                        </form>
                      </details>
                    )}

                    {editable && (
                      <details className="relative">
                        <summary className="btn-secondary btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                          Edit
                        </summary>
                        <form
                          action={updateCrmCampaignAction}
                          className="absolute right-0 z-20 mt-2 w-[30rem] max-w-[calc(100vw-3rem)] space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
                        >
                          <input type="hidden" name="campaignId" value={campaign.id} />
                          <CampaignFields
                            campaign={campaign}
                            prefix={`campaign-${campaign.id}`}
                            segments={segments}
                            tenants={tenants}
                            tags={tags}
                          />
                          <SubmitButton className="w-full" pendingText="Saving…">
                            Save campaign
                          </SubmitButton>
                        </form>
                      </details>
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
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
