import "server-only";

import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { logError } from "@/lib/log";
import { sendSms, sendWhatsApp } from "@/lib/messaging";
import {
  DEFAULT_DISPATCH_BATCH,
  addressForChannel,
  buildMarketingEmailHtml,
  channelBodyWithFooter,
  consentForChannel,
  isCrmChannel,
  recordCrmActivity,
  renderMergeFields,
  resolveCampaignAudience,
  type CrmChannel,
} from "@/lib/crm";

export type DispatchResult = {
  campaignId: string;
  name: string;
  processed: number;
  sent: number;
  failed: number;
  remaining: number;
  status: string;
};

function due(campaign: { status: string; scheduledAt: Date | null }, force: boolean) {
  if (force) return true;
  if (campaign.status === "SENDING") return true;
  if (campaign.status !== "SCHEDULED") return false;
  return Boolean(campaign.scheduledAt && campaign.scheduledAt.getTime() <= Date.now());
}

/** Resolves the campaign audience and queues one recipient row per contact. */
export async function prepareCampaignRecipients(campaignId: string) {
  const campaign = await db.crmCampaign.findUnique({
    where: { id: campaignId },
    include: { segment: { select: { filters: true } } },
  });
  if (!campaign) throw new Error("Campaign not found");
  if (["SENDING", "SENT", "CANCELED"].includes(campaign.status)) {
    throw new Error("This campaign can no longer be prepared");
  }

  const audience = await resolveCampaignAudience(campaign);
  if (audience.contacts.length === 0) {
    throw new Error(
      `No opted-in contacts with a ${
        audience.channel === "EMAIL" ? "email address" : "phone number"
      } match this audience`
    );
  }

  const existing = await db.crmCampaignRecipient.findMany({
    where: {
      campaignId,
      status: { in: ["SENT", "FAILED"] },
      contactId: { not: null },
    },
    select: { contactId: true },
  });
  const alreadyContacted = new Set(
    existing
      .map((recipient) => recipient.contactId)
      .filter((contactId): contactId is string => Boolean(contactId))
  );
  const pendingContacts = audience.contacts.filter(
    (contact) => !alreadyContacted.has(contact.id)
  );

  await db.crmCampaignRecipient.deleteMany({
    where: { campaignId, status: { in: ["PENDING", "SKIPPED"] } },
  });

  if (pendingContacts.length > 0) {
    await db.crmCampaignRecipient.createMany({
      data: pendingContacts.map((contact) => ({
        campaignId,
        contactId: contact.id,
        trackingToken: randomUUID(),
        name: contact.name,
        address: addressForChannel(contact, audience.channel) ?? "",
        status: "PENDING",
      })),
    });
  }

  const [sentCount, failedCount] = await Promise.all([
    db.crmCampaignRecipient.count({ where: { campaignId, status: "SENT" } }),
    db.crmCampaignRecipient.count({ where: { campaignId, status: "FAILED" } }),
  ]);
  await db.crmCampaign.update({
    where: { id: campaignId },
    data: {
      totalCount: pendingContacts.length + sentCount + failedCount,
      sentCount,
      failedCount,
    },
  });

  return {
    queued: pendingContacts.length,
    skipped: audience.skipped + (audience.contacts.length - pendingContacts.length),
    capped: audience.capped,
    channel: audience.channel,
  };
}

async function finishCampaign(campaignId: string) {
  const [sentCount, failedCount, pendingCount] = await Promise.all([
    db.crmCampaignRecipient.count({ where: { campaignId, status: "SENT" } }),
    db.crmCampaignRecipient.count({ where: { campaignId, status: "FAILED" } }),
    db.crmCampaignRecipient.count({ where: { campaignId, status: "PENDING" } }),
  ]);
  const campaign = await db.crmCampaign.findUnique({
    where: { id: campaignId },
    select: { status: true },
  });
  await db.crmCampaign.update({
    where: { id: campaignId },
    data: {
      sentCount,
      failedCount,
      ...(campaign?.status === "CANCELED"
        ? {}
        : {
            status:
              pendingCount === 0 ? (sentCount > 0 ? "SENT" : "FAILED") : "SENDING",
            sentAt: pendingCount === 0 ? new Date() : null,
          }),
    },
  });
  return { sentCount, failedCount, pendingCount };
}

/**
 * Processes a bounded batch of a campaign's queued recipients. Preparing and
 * sending are separate so a scheduled campaign can be queued early but only
 * dispatched when it is due.
 */
export async function dispatchCampaignBatch(
  campaignId: string,
  options: { limit?: number; force?: boolean } = {}
): Promise<DispatchResult> {
  const limit = Math.min(Math.max(options.limit ?? DEFAULT_DISPATCH_BATCH, 1), 100);
  const force = options.force ?? false;
  let campaign = await db.crmCampaign.findUnique({
    where: { id: campaignId },
    include: { segment: { select: { filters: true } } },
  });
  if (!campaign) throw new Error("Campaign not found");
  if (campaign.status === "CANCELED" || campaign.status === "SENT") {
    return {
      campaignId,
      name: campaign.name,
      processed: 0,
      sent: 0,
      failed: 0,
      remaining: 0,
      status: campaign.status,
    };
  }
  if (!due(campaign, force) && campaign.status !== "SENDING") {
    return {
      campaignId,
      name: campaign.name,
      processed: 0,
      sent: 0,
      failed: 0,
      remaining: 0,
      status: campaign.status,
    };
  }

  if (campaign.status === "DRAFT" || campaign.status === "SCHEDULED" || campaign.status === "FAILED") {
    await prepareCampaignRecipients(campaignId);
    await db.crmCampaign.update({
      where: { id: campaignId },
      data: { status: "SENDING", sentAt: null },
    });
    campaign = await db.crmCampaign.findUnique({
      where: { id: campaignId },
      include: { segment: { select: { filters: true } } },
    });
    if (!campaign) throw new Error("Campaign not found");
  }

  const pending = await db.crmCampaignRecipient.findMany({
    where: { campaignId, status: "PENDING" },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  const channel: CrmChannel = isCrmChannel(campaign.channel) ? campaign.channel : "EMAIL";
  const contactIds = pending
    .map((recipient) => recipient.contactId)
    .filter((id): id is string => Boolean(id));
  const contacts = contactIds.length
    ? await db.crmContact.findMany({ where: { id: { in: contactIds } } })
    : [];
  const contactMap = new Map(contacts.map((contact) => [contact.id, contact]));

  let sent = 0;
  let failed = 0;
  let processed = 0;

  for (const recipient of pending) {
    const state = await db.crmCampaign.findUnique({
      where: { id: campaignId },
      select: { status: true },
    });
    if (state?.status === "CANCELED") break;

    processed += 1;
    const contact = recipient.contactId ? contactMap.get(recipient.contactId) : null;
    if (contact?.unsubscribedAt) {
      await db.crmCampaignRecipient.update({
        where: { id: recipient.id },
        data: { status: "SKIPPED", error: "Contact unsubscribed before delivery" },
      });
      continue;
    }

    const contactForMerge = {
      name: contact?.name ?? recipient.name,
      email: contact?.email ?? (channel === "EMAIL" ? recipient.address : null),
      company: contact?.company ?? null,
    };
    const body = renderMergeFields(campaign.body, contactForMerge);
    const subject = renderMergeFields(campaign.subject || campaign.name, contactForMerge);
    // Older recipient rows can predate tracking tokens. Assign one lazily so
    // every delivery still has working unsubscribe, open and click links.
    const token = recipient.trackingToken ?? randomUUID();
    if (!recipient.trackingToken) {
      await db.crmCampaignRecipient.update({
        where: { id: recipient.id },
        data: { trackingToken: token },
      });
    }

    try {
      if (channel === "EMAIL") {
        await sendEmail({
          to: recipient.address,
          subject,
          body: channelBodyWithFooter(body, token),
          html: buildMarketingEmailHtml(body, token),
          tenantId: contact?.tenantId ?? null,
          kind: "MARKETING",
        });
      } else if (channel === "SMS") {
        const result = await sendSms({
          to: recipient.address,
          body: channelBodyWithFooter(body, token),
          campaignId,
          tenantId: contact?.tenantId ?? null,
        });
        if (result.status !== "SENT") {
          throw new Error(result.error ?? "SMS delivery failed");
        }
      } else {
        const result = await sendWhatsApp({
          to: recipient.address,
          body: channelBodyWithFooter(body, token),
          campaignId,
          tenantId: contact?.tenantId ?? null,
        });
        if (result.status !== "SENT") {
          throw new Error(result.error ?? "WhatsApp delivery failed");
        }
      }

      await db.crmCampaignRecipient.update({
        where: { id: recipient.id },
        data: { status: "SENT", sentAt: new Date(), error: null },
      });
      if (contact?.id) {
        await db.crmContact.update({
          where: { id: contact.id },
          data: { lastContactedAt: new Date() },
        });
        await recordCrmActivity({
          contactId: contact.id,
          type: "CAMPAIGN",
          summary: `Received “${campaign.name}” via ${channel.toLowerCase()}`,
          campaignId,
        });
      }
      sent += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await db.crmCampaignRecipient.update({
        where: { id: recipient.id },
        data: { status: "FAILED", error: message.slice(0, 1_000) },
      });
      failed += 1;
      await logError("CRM campaign delivery failed", {
        campaignId,
        recipientId: recipient.id,
        channel,
        error: message,
      });
    }
  }

  const counts = await finishCampaign(campaignId);
  const finalCampaign = await db.crmCampaign.findUnique({
    where: { id: campaignId },
    select: { name: true, status: true },
  });
  return {
    campaignId,
    name: finalCampaign?.name ?? campaign.name,
    processed,
    sent,
    failed,
    remaining: counts.pendingCount,
    status: finalCampaign?.status ?? "SENDING",
  };
}

/** Sends due scheduled campaigns and continues batches that are in progress. */
export async function dispatchDueCampaigns(options: { campaignLimit?: number; batchSize?: number } = {}) {
  const now = new Date();
  const campaignLimit = Math.min(Math.max(options.campaignLimit ?? 3, 1), 10);
  const batchSize = Math.min(Math.max(options.batchSize ?? DEFAULT_DISPATCH_BATCH, 1), 100);
  const campaigns = await db.crmCampaign.findMany({
    where: {
      OR: [
        { status: "SCHEDULED", scheduledAt: { lte: now } },
        { status: "SENDING" },
      ],
    },
    orderBy: [{ scheduledAt: "asc" }, { createdAt: "asc" }],
    take: campaignLimit,
  });

  const results: DispatchResult[] = [];
  for (const campaign of campaigns) {
    try {
      results.push(await dispatchCampaignBatch(campaign.id, { limit: batchSize, force: true }));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await logError("CRM campaign dispatch failed", { campaignId: campaign.id, error: message });
      await db.crmCampaign
        .update({
          where: { id: campaign.id },
          data: { status: "FAILED", sentAt: new Date() },
        })
        .catch(() => undefined);
    }
  }
  return { campaigns: results.length, results };
}

/** Requeues failed recipients for another delivery attempt. */
export async function retryFailedCampaign(campaignId: string) {
  const campaign = await db.crmCampaign.findUnique({
    where: { id: campaignId },
    select: { id: true, status: true },
  });
  if (!campaign) throw new Error("Campaign not found");
  if (campaign.status === "SENDING") throw new Error("This campaign is already sending");

  const reset = await db.crmCampaignRecipient.updateMany({
    where: { campaignId, status: "FAILED" },
    data: { status: "PENDING", error: null },
  });
  if (reset.count === 0) throw new Error("This campaign has no failed recipients to retry");

  await db.crmCampaign.update({
    where: { id: campaignId },
    data: { status: "SENDING", sentAt: null },
  });
  return { reset: reset.count };
}

export function channelLabel(channel: string) {
  if (!isCrmChannel(channel)) return channel;
  return channel === "EMAIL" ? "Email" : channel === "SMS" ? "SMS" : "WhatsApp";
}

export { addressForChannel, consentForChannel };
