import "server-only";

import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

export const CRM_STAGES = ["LEAD", "QUALIFIED", "CUSTOMER", "PARTNER", "CHURNED"] as const;
export type CrmStage = (typeof CRM_STAGES)[number];

export const CRM_SOURCES = [
  "MANUAL",
  "WEBSITE",
  "REFERRAL",
  "EVENT",
  "IMPORT",
  "WORKSPACE",
] as const;
export type CrmSource = (typeof CRM_SOURCES)[number];

export const CRM_CHANNELS = ["EMAIL", "SMS", "WHATSAPP"] as const;
export type CrmChannel = (typeof CRM_CHANNELS)[number];

export const CRM_CAMPAIGN_STATUSES = [
  "DRAFT",
  "SCHEDULED",
  "SENDING",
  "SENT",
  "FAILED",
  "CANCELED",
] as const;
export type CrmCampaignStatus = (typeof CRM_CAMPAIGN_STATUSES)[number];

export const CRM_ACTIVITY_TYPES = [
  "NOTE",
  "CAMPAIGN",
  "STAGE",
  "CONSENT",
  "IMPORT",
  "UNSUBSCRIBE",
] as const;

export const MAX_CAMPAIGN_RECIPIENTS = 2_000;
export const MAX_CONTACT_IMPORT = 1_000;
export const DEFAULT_DISPATCH_BATCH = 25;

export function isCrmStage(value: unknown): value is CrmStage {
  return typeof value === "string" && (CRM_STAGES as readonly string[]).includes(value);
}

export function isCrmSource(value: unknown): value is CrmSource {
  return typeof value === "string" && (CRM_SOURCES as readonly string[]).includes(value);
}

export function isCrmChannel(value: unknown): value is CrmChannel {
  return typeof value === "string" && (CRM_CHANNELS as readonly string[]).includes(value);
}

export function parseTags(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 12);
  } catch {
    return [];
  }
}

export function tagsFromInput(raw: string | null | undefined) {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((tag) => tag.trim().slice(0, 40))
        .filter(Boolean)
    )
  ).slice(0, 12);
}

export const CrmSegmentFiltersSchema = z.object({
  stages: z.array(z.enum(CRM_STAGES)).max(10).optional(),
  sources: z.array(z.enum(CRM_SOURCES)).max(10).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  channel: z.enum(CRM_CHANNELS).optional(),
  tenantId: z.string().trim().max(100).optional(),
  createdWithinDays: z.number().int().min(0).max(3_650).optional(),
});

export type CrmSegmentFilters = z.infer<typeof CrmSegmentFiltersSchema>;

export function parseSegmentFilters(raw: string | null | undefined): CrmSegmentFilters {
  if (!raw) return {};
  try {
    const parsed = CrmSegmentFiltersSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

export function serializeSegmentFilters(filters: CrmSegmentFilters) {
  return JSON.stringify(CrmSegmentFiltersSchema.parse(filters));
}

/**
 * Converts a saved segment definition into a Prisma contact filter. Marketing
 * queries also exclude contacts who have unsubscribed from all channels.
 */
export function contactWhereForFilters(
  filters: CrmSegmentFilters,
  options: { marketingOnly?: boolean } = {}
): Prisma.CrmContactWhereInput {
  const and: Prisma.CrmContactWhereInput[] = [];

  if (filters.stages?.length) and.push({ stage: { in: filters.stages } });
  if (filters.sources?.length) and.push({ source: { in: filters.sources } });
  for (const tag of filters.tags ?? []) {
    and.push({ tags: { contains: JSON.stringify(tag), mode: "insensitive" } });
  }
  if (filters.channel === "EMAIL") {
    and.push({ email: { not: null }, consentEmail: true });
  } else if (filters.channel === "SMS") {
    and.push({ phone: { not: null }, consentSms: true });
  } else if (filters.channel === "WHATSAPP") {
    and.push({ phone: { not: null }, consentWhatsapp: true });
  }
  if (filters.tenantId) and.push({ tenantId: filters.tenantId });
  if (filters.createdWithinDays && filters.createdWithinDays > 0) {
    and.push({
      createdAt: { gte: new Date(Date.now() - filters.createdWithinDays * 86_400_000) },
    });
  }
  if (options.marketingOnly) and.push({ unsubscribedAt: null });

  return and.length ? { AND: and } : {};
}

export function splitContactWhere(where: Prisma.CrmContactWhereInput) {
  return { AND: Object.keys(where).length ? [where] : [] };
}

export type CampaignAudienceInput = {
  audience: string;
  audienceValue: string | null;
  segment?: { filters: string } | null;
};

/** The segment filter implied by a campaign audience selection. */
export function campaignAudienceFilters(campaign: CampaignAudienceInput): CrmSegmentFilters {
  if (campaign.audience === "TAG" && campaign.audienceValue) {
    return { tags: [campaign.audienceValue] };
  }
  if (campaign.audience === "STAGE" && campaign.audienceValue) {
    return isCrmStage(campaign.audienceValue)
      ? { stages: [campaign.audienceValue] }
      : {};
  }
  if (campaign.audience === "WORKSPACE" && campaign.audienceValue) {
    return { tenantId: campaign.audienceValue };
  }
  if (campaign.audience === "SEGMENT" && campaign.segment) {
    return parseSegmentFilters(campaign.segment.filters);
  }
  return {};
}

export function addressForChannel(contact: { email: string | null; phone: string | null }, channel: CrmChannel) {
  return channel === "EMAIL" ? contact.email : contact.phone;
}

export function consentForChannel(
  contact: { consentEmail: boolean; consentSms: boolean; consentWhatsapp: boolean },
  channel: CrmChannel
) {
  if (channel === "EMAIL") return contact.consentEmail;
  if (channel === "SMS") return contact.consentSms;
  return contact.consentWhatsapp;
}

export type CampaignContact = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  tags: string;
  tenantId: string | null;
  consentEmail: boolean;
  consentSms: boolean;
  consentWhatsapp: boolean;
  unsubscribedAt: Date | null;
};

export async function resolveCampaignAudience(campaign: {
  channel: string;
  audience: string;
  audienceValue: string | null;
  segment?: { filters: string } | null;
}) {
  const channel: CrmChannel = isCrmChannel(campaign.channel) ? campaign.channel : "EMAIL";
  const filters = campaignAudienceFilters(campaign);
  const contacts = await db.crmContact.findMany({
    where: contactWhereForFilters(filters, { marketingOnly: true }),
    orderBy: { createdAt: "desc" },
    take: MAX_CAMPAIGN_RECIPIENTS + 1,
  });

  const eligible = contacts.filter((contact) => {
    const address = addressForChannel(contact, channel);
    return Boolean(address && consentForChannel(contact, channel));
  });

  return {
    channel,
    contacts: eligible.slice(0, MAX_CAMPAIGN_RECIPIENTS) as CampaignContact[],
    skipped: contacts.length - eligible.length,
    capped: contacts.length > MAX_CAMPAIGN_RECIPIENTS,
  };
}

export function renderMergeFields(
  template: string,
  contact: { name: string; email: string | null; company: string | null }
) {
  const firstName = contact.name.split(/\s+/)[0] ?? contact.name;
  return template
    .replaceAll("{{name}}", contact.name)
    .replaceAll("{{first_name}}", firstName)
    .replaceAll("{{email}}", contact.email ?? "")
    .replaceAll("{{company}}", contact.company ?? "");
}

export function publicAppUrl(path = "") {
  const base = process.env.APP_URL?.trim() || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}${path}`;
}

export function unsubscribeUrl(token: string) {
  return publicAppUrl(`/unsubscribe/${encodeURIComponent(token)}`);
}

export function openTrackingUrl(token: string) {
  return publicAppUrl(`/api/crm/track/open/${encodeURIComponent(token)}`);
}

export function clickTrackingUrl(token: string, target: string) {
  return publicAppUrl(
    `/api/crm/track/click/${encodeURIComponent(token)}?url=${encodeURIComponent(target)}`
  );
}

export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Builds a simple, client-safe HTML email from the campaign's plain text with
 * click tracking, an unsubscribe footer and an invisible open pixel.
 */
export function buildMarketingEmailHtml(body: string, token: string) {
  const linked = body
    .split(/(https?:\/\/[^\s]+)/g)
    .map((part) =>
      /^https?:\/\//.test(part)
        ? `<a href="${escapeHtml(clickTrackingUrl(token, part))}">${escapeHtml(part)}</a>`
        : escapeHtml(part).replaceAll("\n", "<br />")
    )
    .join("");

  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f8fafc;">
<div style="max-width:640px;margin:0 auto;padding:28px 20px;font-family:Arial,Helvetica,sans-serif;color:#0f172a;font-size:15px;line-height:1.65;">
${linked}
<hr style="border:0;border-top:1px solid #e2e8f0;margin:28px 0 14px;" />
<p style="font-size:11px;color:#64748b;line-height:1.5;margin:0;">
You are receiving this message because you opted in to updates. If this is not useful,
<a href="${escapeHtml(unsubscribeUrl(token))}" style="color:#64748b;">unsubscribe here</a>.
</p>
</div>
<img src="${escapeHtml(openTrackingUrl(token))}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;opacity:0;" />
</body></html>`;
}

export function channelBodyWithFooter(body: string, token: string) {
  return `${body.trim()}\n\nUnsubscribe: ${unsubscribeUrl(token)}`;
}

export async function recordCrmActivity(input: {
  contactId: string;
  type: string;
  summary: string;
  detail?: string | null;
  actorId?: string | null;
  campaignId?: string | null;
}) {
  try {
    await db.crmActivity.create({
      data: {
        contactId: input.contactId,
        type: input.type.slice(0, 40),
        summary: input.summary.slice(0, 300),
        detail: input.detail?.slice(0, 4_000) ?? null,
        actorId: input.actorId ?? null,
        campaignId: input.campaignId ?? null,
      },
    });
  } catch (error) {
    console.error("[crm] Failed to record activity", error);
  }
}
