"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { sendEmail } from "@/lib/email";
import { sendSms, sendWhatsApp } from "@/lib/messaging";

const CRM_STAGES = ["LEAD", "QUALIFIED", "CUSTOMER", "PARTNER", "CHURNED"] as const;
type CrmStage = (typeof CRM_STAGES)[number];

const CRM_SOURCES = ["MANUAL", "WEBSITE", "REFERRAL", "EVENT", "IMPORT", "WORKSPACE"] as const;
type CrmSource = (typeof CRM_SOURCES)[number];

const CAMPAIGN_CHANNELS = ["EMAIL", "SMS", "WHATSAPP"] as const;
type CampaignChannel = (typeof CAMPAIGN_CHANNELS)[number];

const CAMPAIGN_AUDIENCES = ["ALL", "TAG", "STAGE", "WORKSPACE"] as const;
type CampaignAudience = (typeof CAMPAIGN_AUDIENCES)[number];

const MAX_CAMPAIGN_RECIPIENTS = 100;

function text(formData: FormData, key: string, max = 500) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function contactsFail(message: string): never {
  redirect(`/admin/crm?tab=contacts&error=${encodeURIComponent(message)}`);
}

function contactsDone(message: string): never {
  revalidatePath("/admin/crm");
  redirect(`/admin/crm?tab=contacts&saved=${encodeURIComponent(message)}`);
}

function campaignsFail(message: string): never {
  redirect(`/admin/crm?tab=campaigns&error=${encodeURIComponent(message)}`);
}

function campaignsDone(message: string): never {
  revalidatePath("/admin/crm");
  redirect(`/admin/crm?tab=campaigns&saved=${encodeURIComponent(message)}`);
}

function parseTags(raw: string | null | undefined): string[] {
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

function tagsFromInput(raw: string) {
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((tag) => tag.trim().slice(0, 40))
        .filter(Boolean)
    )
  ).slice(0, 12);
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function contactFields(formData: FormData) {
  const name = text(formData, "name", 120);
  const email = text(formData, "email", 200).toLowerCase();
  const phone = text(formData, "phone", 60);
  const company = text(formData, "company", 160);
  const jobTitle = text(formData, "jobTitle", 120);
  const notes = text(formData, "notes", 2_000);
  const tags = tagsFromInput(text(formData, "tags", 500));
  const stageRaw = text(formData, "stage", 30).toUpperCase();
  const sourceRaw = text(formData, "source", 30).toUpperCase();

  if (!name) contactsFail("Contact name is required");
  if (email && !isEmail(email)) contactsFail("Enter a valid contact email");
  if (!email && !phone) contactsFail("Add at least an email address or phone number");

  const stage: CrmStage = CRM_STAGES.includes(stageRaw as CrmStage)
    ? (stageRaw as CrmStage)
    : "LEAD";
  const source: CrmSource = CRM_SOURCES.includes(sourceRaw as CrmSource)
    ? (sourceRaw as CrmSource)
    : "MANUAL";

  return {
    name,
    email: email || null,
    phone: phone || null,
    company: company || null,
    jobTitle: jobTitle || null,
    notes: notes || null,
    tags: JSON.stringify(tags),
    stage,
    source,
    consentEmail: formData.get("consentEmail") === "on",
    consentSms: formData.get("consentSms") === "on",
    consentWhatsapp: formData.get("consentWhatsapp") === "on",
  };
}

export async function createCrmContactAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const fields = contactFields(formData);
  if (fields.email) {
    const existing = await db.crmContact.findUnique({
      where: { email: fields.email },
      select: { id: true },
    });
    if (existing) contactsFail("A contact with that email already exists");
  }

  const contact = await db.crmContact.create({
    data: { ...fields, createdById: session.user.id },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.contact_created",
    target: contact.id,
    meta: { name: contact.name, email: contact.email, stage: contact.stage },
  });
  contactsDone(`${contact.name} added to CRM`);
}

export async function updateCrmContactAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const contactId = text(formData, "contactId", 100);
  const contact = await db.crmContact.findUnique({ where: { id: contactId } });
  if (!contact) contactsFail("Contact not found");
  const fields = contactFields(formData);
  if (fields.email && fields.email !== contact.email) {
    const existing = await db.crmContact.findUnique({
      where: { email: fields.email },
      select: { id: true },
    });
    if (existing && existing.id !== contact.id) {
      contactsFail("A contact with that email already exists");
    }
  }

  await db.crmContact.update({ where: { id: contact.id }, data: fields });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.contact_updated",
    target: contact.id,
    meta: { name: fields.name, email: fields.email, stage: fields.stage },
  });
  contactsDone(`${fields.name} updated`);
}

export async function deleteCrmContactAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const contactId = text(formData, "contactId", 100);
  const contact = await db.crmContact.findUnique({
    where: { id: contactId },
    select: { id: true, name: true },
  });
  if (!contact) contactsFail("Contact not found");

  await db.crmContact.delete({ where: { id: contact.id } });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.contact_deleted",
    target: contact.id,
    meta: { name: contact.name },
  });
  contactsDone(`${contact.name} removed from CRM`);
}

export async function importWorkspaceOwnersAction() {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const tenants = await db.tenant.findMany({
    select: {
      id: true,
      name: true,
      memberships: {
        where: { role: "OWNER", status: "ACTIVE" },
        take: 1,
        select: { user: { select: { id: true, name: true, email: true } } },
      },
    },
    take: 500,
  });

  let imported = 0;
  let updated = 0;
  for (const tenant of tenants) {
    const owner = tenant.memberships[0]?.user;
    if (!owner?.email) continue;
    const existing = await db.crmContact.findUnique({
      where: { email: owner.email },
      select: { id: true },
    });
    const data = {
      name: owner.name,
      email: owner.email,
      company: tenant.name,
      tenantId: tenant.id,
      stage: "CUSTOMER",
      source: "WORKSPACE",
    };
    if (existing) {
      await db.crmContact.update({ where: { id: existing.id }, data });
      updated += 1;
    } else {
      await db.crmContact.create({
        data: {
          ...data,
          // Importing a workspace owner is not marketing consent; leave the
          // channels off until the contact opts in.
          consentEmail: false,
          consentSms: false,
          consentWhatsapp: false,
          createdById: session.user.id,
        },
      });
      imported += 1;
    }
  }

  await audit({
    actorId: session.user.id,
    action: "admin.crm.workspace_owners_imported",
    target: "workspace_owners",
    meta: { imported, updated },
  });
  contactsDone(
    `Workspace owners synced: ${imported} new, ${updated} refreshed`
  );
}

function campaignFields(formData: FormData) {
  const name = text(formData, "name", 160);
  const channelRaw = text(formData, "channel", 20).toUpperCase();
  const subject = text(formData, "subject", 200);
  const body = text(formData, "body", 4_000);
  const audienceRaw = text(formData, "audience", 20).toUpperCase();
  const audienceValue = text(formData, "audienceValue", 200);

  if (!name) campaignsFail("Campaign name is required");
  if (!body) campaignsFail("Campaign message body is required");
  const channel: CampaignChannel = CAMPAIGN_CHANNELS.includes(channelRaw as CampaignChannel)
    ? (channelRaw as CampaignChannel)
    : "EMAIL";
  const audience: CampaignAudience = CAMPAIGN_AUDIENCES.includes(
    audienceRaw as CampaignAudience
  )
    ? (audienceRaw as CampaignAudience)
    : "ALL";
  if (audience !== "ALL" && !audienceValue) {
    campaignsFail("Choose the tag, stage or workspace for this audience");
  }
  if (channel === "EMAIL" && !subject) campaignsFail("Email campaigns need a subject line");

  return { name, channel, subject, body, audience, audienceValue: audienceValue || null };
}

export async function createCrmCampaignAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const fields = campaignFields(formData);
  const campaign = await db.crmCampaign.create({
    data: { ...fields, createdById: session.user.id },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.campaign_created",
    target: campaign.id,
    meta: { name: campaign.name, channel: campaign.channel, audience: campaign.audience },
  });
  campaignsDone(`Campaign “${campaign.name}” created`);
}

export async function updateCrmCampaignAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const campaignId = text(formData, "campaignId", 100);
  const campaign = await db.crmCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) campaignsFail("Campaign not found");
  if (campaign.status === "SENT" || campaign.status === "SENDING") {
    campaignsFail("Sent campaigns cannot be edited");
  }
  const fields = campaignFields(formData);

  await db.crmCampaign.update({ where: { id: campaign.id }, data: fields });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.campaign_updated",
    target: campaign.id,
    meta: { name: fields.name, channel: fields.channel },
  });
  campaignsDone(`Campaign “${fields.name}” updated`);
}

export async function deleteCrmCampaignAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const campaignId = text(formData, "campaignId", 100);
  const campaign = await db.crmCampaign.findUnique({
    where: { id: campaignId },
    select: { id: true, name: true, status: true },
  });
  if (!campaign) campaignsFail("Campaign not found");
  if (campaign.status === "SENDING") campaignsFail("A campaign is currently sending");

  await db.crmCampaign.delete({ where: { id: campaign.id } });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.campaign_deleted",
    target: campaign.id,
    meta: { name: campaign.name },
  });
  campaignsDone(`Campaign “${campaign.name}” deleted`);
}

type ContactForSend = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  consentEmail: boolean;
  consentSms: boolean;
  consentWhatsapp: boolean;
};

function audienceWhere(campaign: {
  audience: string;
  audienceValue: string | null;
}) {
  if (campaign.audience === "STAGE" && campaign.audienceValue) {
    return { stage: campaign.audienceValue };
  }
  if (campaign.audience === "WORKSPACE" && campaign.audienceValue) {
    return { tenantId: campaign.audienceValue };
  }
  return {};
}

function matchesTag(contact: { tags: string }, value: string | null) {
  if (!value) return false;
  const tag = value.trim().toLowerCase();
  return parseTags(contact.tags).some((entry) => entry.toLowerCase() === tag);
}

function renderTemplate(template: string, contact: ContactForSend) {
  const firstName = contact.name.split(/\s+/)[0] ?? contact.name;
  return template
    .replaceAll("{{name}}", contact.name)
    .replaceAll("{{first_name}}", firstName)
    .replaceAll("{{email}}", contact.email ?? "")
    .replaceAll("{{company}}", contact.company ?? "");
}

export async function sendCrmCampaignAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const campaignId = text(formData, "campaignId", 100);
  const campaign = await db.crmCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) campaignsFail("Campaign not found");
  if (campaign.status === "SENT") campaignsFail("This campaign has already been sent");
  if (campaign.status === "SENDING") campaignsFail("This campaign is already sending");

  const candidates = await db.crmContact.findMany({
    where: audienceWhere(campaign),
    orderBy: { createdAt: "desc" },
    take: MAX_CAMPAIGN_RECIPIENTS * 2,
  });
  const audience =
    campaign.audience === "TAG"
      ? candidates.filter((contact) => matchesTag(contact, campaign.audienceValue))
      : candidates;

  const channel = CAMPAIGN_CHANNELS.includes(campaign.channel as CampaignChannel)
    ? (campaign.channel as CampaignChannel)
    : "EMAIL";
  const recipients = audience
    .map((contact) => {
      const address =
        channel === "EMAIL" ? contact.email : contact.phone;
      const consent =
        channel === "EMAIL"
          ? contact.consentEmail
          : channel === "SMS"
            ? contact.consentSms
            : contact.consentWhatsapp;
      return { contact, address, consent };
    })
    .filter(
      (entry): entry is { contact: (typeof audience)[number]; address: string; consent: boolean } =>
        Boolean(entry.address && entry.consent)
    )
    .slice(0, MAX_CAMPAIGN_RECIPIENTS);

  if (recipients.length === 0) {
    campaignsFail(
      `No opted-in contacts with a ${channel === "EMAIL" ? "email address" : "phone number"} match this audience`
    );
  }

  await db.crmCampaignRecipient.deleteMany({ where: { campaignId: campaign.id } });
  await db.crmCampaign.update({
    where: { id: campaign.id },
    data: {
      status: "SENDING",
      totalCount: recipients.length,
      sentCount: 0,
      failedCount: 0,
      scheduledAt: null,
    },
  });

  let sent = 0;
  let failed = 0;
  const now = new Date();

  for (const { contact, address } of recipients) {
    const body = renderTemplate(campaign.body, contact);
    const subject = renderTemplate(campaign.subject || campaign.name, contact);
    const recipient = await db.crmCampaignRecipient.create({
      data: {
        campaignId: campaign.id,
        contactId: contact.id,
        name: contact.name,
        address,
        status: "PENDING",
      },
    });

    try {
      if (channel === "EMAIL") {
        await sendEmail({
          to: address,
          subject,
          body,
          tenantId: null,
          kind: "MARKETING",
        });
        await db.crmCampaignRecipient.update({
          where: { id: recipient.id },
          data: { status: "SENT", sentAt: new Date() },
        });
        sent += 1;
      } else {
        const result =
          channel === "SMS"
            ? await sendSms({ to: address, body, campaignId: campaign.id })
            : await sendWhatsApp({ to: address, body, campaignId: campaign.id });
        if (result.status === "SENT") {
          await db.crmCampaignRecipient.update({
            where: { id: recipient.id },
            data: { status: "SENT", sentAt: new Date() },
          });
          sent += 1;
        } else {
          await db.crmCampaignRecipient.update({
            where: { id: recipient.id },
            data: { status: "FAILED", error: result.error ?? "Delivery failed" },
          });
          failed += 1;
        }
      }
      await db.crmContact.update({
        where: { id: contact.id },
        data: { lastContactedAt: now },
      });
    } catch (error) {
      failed += 1;
      await db.crmCampaignRecipient.update({
        where: { id: recipient.id },
        data: {
          status: "FAILED",
          error: (error instanceof Error ? error.message : String(error)).slice(0, 1_000),
        },
      });
    }
  }

  await db.crmCampaign.update({
    where: { id: campaign.id },
    data: {
      status: sent > 0 ? "SENT" : "FAILED",
      sentAt: new Date(),
      sentCount: sent,
      failedCount: failed,
    },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.campaign_sent",
    target: campaign.id,
    meta: {
      name: campaign.name,
      channel,
      audience: campaign.audience,
      sent,
      failed,
    },
  });
  campaignsDone(
    `“${campaign.name}” sent to ${sent} recipient${sent === 1 ? "" : "s"}${failed ? `, ${failed} failed` : ""}`
  );
}
