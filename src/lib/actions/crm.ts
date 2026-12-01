"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { sendEmail } from "@/lib/email";
import { sendSms, sendWhatsApp } from "@/lib/messaging";
import { logError } from "@/lib/log";
import {
  dispatchCampaignBatch,
  prepareCampaignRecipients,
  retryFailedCampaign,
} from "@/lib/crm-dispatch";
import {
  MAX_CAMPAIGN_RECIPIENTS,
  MAX_CONTACT_IMPORT,
  isCrmChannel,
  isCrmSource,
  isCrmStage,
  parseTags,
  recordCrmActivity,
  renderMergeFields,
  serializeSegmentFilters,
  tagsFromInput,
  type CrmChannel,
} from "@/lib/crm";

function text(formData: FormData, key: string, max = 500) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function list(formData: FormData, key: string) {
  return formData
    .getAll(key)
    .map((value) => String(value).trim())
    .filter(Boolean);
}

function fail(tab: string, message: string): never {
  redirect(`/admin/crm?tab=${tab}&error=${encodeURIComponent(message)}`);
}

function done(tab: string, message: string): never {
  revalidatePath("/admin/crm");
  redirect(`/admin/crm?tab=${tab}&saved=${encodeURIComponent(message)}`);
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function parseBool(value: string | undefined, fallback: boolean) {
  if (value === undefined || value.trim() === "") return fallback;
  return ["1", "true", "yes", "y", "on", "opted in"].includes(value.trim().toLowerCase());
}

function parseDate(value: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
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

  if (!name) fail("contacts", "Contact name is required");
  if (email && !isEmail(email)) fail("contacts", "Enter a valid contact email");
  if (!email && !phone) fail("contacts", "Add at least an email address or phone number");

  const stage = isCrmStage(stageRaw) ? stageRaw : "LEAD";
  const source = isCrmSource(sourceRaw) ? sourceRaw : "MANUAL";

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

/* ── Contacts ─────────────────────────────────────────────────────────── */

export async function createCrmContactAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const fields = contactFields(formData);
  if (fields.email) {
    const existing = await db.crmContact.findUnique({
      where: { email: fields.email },
      select: { id: true },
    });
    if (existing) fail("contacts", "A contact with that email already exists");
  }

  const contact = await db.crmContact.create({
    data: { ...fields, createdById: session.user.id },
  });
  await recordCrmActivity({
    contactId: contact.id,
    type: "IMPORT",
    summary: "Contact created",
    actorId: session.user.id,
  });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.contact_created",
    target: contact.id,
    meta: { name: contact.name, email: contact.email, stage: contact.stage },
  });
  done("contacts", `${contact.name} added to CRM`);
}

export async function updateCrmContactAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const contactId = text(formData, "contactId", 100);
  const contact = await db.crmContact.findUnique({ where: { id: contactId } });
  if (!contact) fail("contacts", "Contact not found");
  const fields = contactFields(formData);
  if (fields.email && fields.email !== contact.email) {
    const existing = await db.crmContact.findUnique({
      where: { email: fields.email },
      select: { id: true },
    });
    if (existing && existing.id !== contact.id) {
      fail("contacts", "A contact with that email already exists");
    }
  }

  await db.crmContact.update({ where: { id: contact.id }, data: fields });
  if (contact.stage !== fields.stage) {
    await recordCrmActivity({
      contactId: contact.id,
      type: "STAGE",
      summary: `Stage changed from ${contact.stage} to ${fields.stage}`,
      actorId: session.user.id,
    });
  }
  await audit({
    actorId: session.user.id,
    action: "admin.crm.contact_updated",
    target: contact.id,
    meta: { name: fields.name, email: fields.email, stage: fields.stage },
  });

  const returnTo = text(formData, "returnTo", 200);
  if (/^\/admin\/crm\/contacts\/[a-zA-Z0-9_-]+$/.test(returnTo)) {
    revalidatePath(returnTo);
    revalidatePath("/admin/crm");
    redirect(`${returnTo}?saved=${encodeURIComponent(`${fields.name} updated`)}`);
  }
  done("contacts", `${fields.name} updated`);
}

export async function deleteCrmContactAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const contactId = text(formData, "contactId", 100);
  const contact = await db.crmContact.findUnique({
    where: { id: contactId },
    select: { id: true, name: true },
  });
  if (!contact) fail("contacts", "Contact not found");

  await db.crmContact.delete({ where: { id: contact.id } });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.contact_deleted",
    target: contact.id,
    meta: { name: contact.name },
  });
  done("contacts", `${contact.name} removed from CRM`);
}

export async function addCrmActivityAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const contactId = text(formData, "contactId", 100);
  const summary = text(formData, "summary", 300);
  const detail = text(formData, "detail", 4_000);
  if (!contactId) fail("contacts", "Contact is required");
  if (!summary) fail("contacts", "Add a short summary for the note");
  const contact = await db.crmContact.findUnique({
    where: { id: contactId },
    select: { id: true, name: true },
  });
  if (!contact) fail("contacts", "Contact not found");

  await recordCrmActivity({
    contactId,
    type: "NOTE",
    summary,
    detail: detail || null,
    actorId: session.user.id,
  });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.contact_note_added",
    target: contactId,
    meta: { contact: contact.name, summary },
  });
  redirect(`/admin/crm/contacts/${contactId}?saved=${encodeURIComponent("Note added")}`);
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
      const contact = await db.crmContact.create({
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
      await recordCrmActivity({
        contactId: contact.id,
        type: "IMPORT",
        summary: "Imported from workspace owners",
        actorId: session.user.id,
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
  done("contacts", `Workspace owners synced: ${imported} new, ${updated} refreshed`);
}

/** Minimal RFC-style CSV parser, including quoted fields and embedded newlines. */
function parseCsv(input: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((entry) => entry.some((cell) => cell.trim() !== ""));
}

function headerIndex(headers: string[], name: string) {
  return headers.indexOf(name);
}

export async function importCrmContactsAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const file = formData.get("file");
  let raw = text(formData, "csv", 1_000_000);

  if (file instanceof File && file.size > 0) {
    if (file.size > 1_000_000) fail("contacts", "CSV files must be 1 MB or smaller");
    raw = await file.text();
  }
  if (!raw.trim()) fail("contacts", "Paste CSV content or choose a CSV file");

  const rows = parseCsv(raw);
  if (rows.length < 2) fail("contacts", "The CSV needs a header row and at least one contact");
  const headers = rows[0].map((header) => header.trim().replace(/^\uFEFF/, "").toLowerCase());
  const nameIndex = headerIndex(headers, "name");
  const emailIndex = headerIndex(headers, "email");
  const phoneIndex = headerIndex(headers, "phone");
  if (nameIndex < 0) fail("contacts", "The CSV header must include a name column");
  if (emailIndex < 0 && phoneIndex < 0) {
    fail("contacts", "The CSV header must include an email or phone column");
  }

  const bodyRows = rows.slice(1, MAX_CONTACT_IMPORT + 1);
  let imported = 0;
  let updated = 0;
  let skipped = 0;

  for (const row of bodyRows) {
    const name = (row[nameIndex] ?? "").trim().slice(0, 120);
    const email = emailIndex >= 0 ? (row[emailIndex] ?? "").trim().toLowerCase().slice(0, 200) : "";
    const phone = phoneIndex >= 0 ? (row[phoneIndex] ?? "").trim().slice(0, 60) : "";
    if (!name || (!email && !phone) || (email && !isEmail(email))) {
      skipped += 1;
      continue;
    }

    const get = (key: string) => {
      const index = headerIndex(headers, key);
      return index >= 0 ? (row[index] ?? "").trim() : "";
    };
    const stageRaw = get("stage").toUpperCase();
    const sourceRaw = get("source").toUpperCase();
    const stage = isCrmStage(stageRaw) ? stageRaw : "LEAD";
    const source = isCrmSource(sourceRaw) ? sourceRaw : "IMPORT";
    const tags = tagsFromInput(get("tags"));
    const company = get("company").slice(0, 160);
    const jobTitle = (get("jobtitle") || get("job_title")).slice(0, 160);
    const notes = get("notes").slice(0, 2_000);
    const existing = email
      ? await db.crmContact.findUnique({ where: { email } })
      : await db.crmContact.findFirst({ where: { phone } });

    const mergedTags = JSON.stringify(
      Array.from(new Set([...parseTags(existing?.tags), ...tags])).slice(0, 12)
    );
    const base = {
      name,
      email: email || null,
      phone: phone || null,
      company: company || null,
      jobTitle: jobTitle || null,
      stage,
      source,
      notes: notes || null,
      tags: mergedTags,
    };
    const consent = {
      ...(headerIndex(headers, "consentemail") >= 0 && get("consentemail") !== ""
        ? { consentEmail: parseBool(get("consentemail"), false) }
        : {}),
      ...(headerIndex(headers, "consentsms") >= 0 && get("consentsms") !== ""
        ? { consentSms: parseBool(get("consentsms"), false) }
        : {}),
      ...(headerIndex(headers, "consentwhatsapp") >= 0 && get("consentwhatsapp") !== ""
        ? { consentWhatsapp: parseBool(get("consentwhatsapp"), false) }
        : {}),
    };

    if (existing) {
      // Only overwrite fields the CSV actually supplied. Re-importing a partial
      // file must not blank out an existing email, phone or pipeline stage.
      await db.crmContact.update({
        where: { id: existing.id },
        data: {
          name,
          tags: mergedTags,
          ...(email ? { email } : {}),
          ...(phone ? { phone } : {}),
          ...(company ? { company } : {}),
          ...(jobTitle ? { jobTitle } : {}),
          ...(notes ? { notes } : {}),
          ...(isCrmStage(stageRaw) ? { stage: stageRaw } : {}),
          ...(isCrmSource(sourceRaw) ? { source: sourceRaw } : {}),
          ...consent,
        },
      });
      updated += 1;
    } else {
      const contact = await db.crmContact.create({
        data: {
          ...base,
          consentEmail: consent.consentEmail ?? false,
          consentSms: consent.consentSms ?? false,
          consentWhatsapp: consent.consentWhatsapp ?? false,
          createdById: session.user.id,
        },
      });
      await recordCrmActivity({
        contactId: contact.id,
        type: "IMPORT",
        summary: "Imported from CSV",
        actorId: session.user.id,
      });
      imported += 1;
    }
  }

  await audit({
    actorId: session.user.id,
    action: "admin.crm.contacts_imported",
    target: "csv_import",
    meta: { imported, updated, skipped },
  });
  done(
    "contacts",
    `CSV import finished: ${imported} new, ${updated} updated${
      skipped ? `, ${skipped} skipped` : ""
    }`
  );
}

export async function bulkUpdateCrmContactsAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const ids = Array.from(new Set(list(formData, "contactIds"))).slice(0, 500);
  if (ids.length === 0) fail("contacts", "Select at least one contact");
  const action = text(formData, "bulkAction", 30);
  const value = text(formData, "bulkValue", 200);

  if (action === "stage") {
    const stage = value.toUpperCase();
    if (!isCrmStage(stage)) fail("contacts", "Choose a valid stage");
    await db.crmContact.updateMany({ where: { id: { in: ids } }, data: { stage } });
  } else if (action === "source") {
    const source = value.toUpperCase();
    if (!isCrmSource(source)) fail("contacts", "Choose a valid source");
    await db.crmContact.updateMany({ where: { id: { in: ids } }, data: { source } });
  } else if (action === "addTag" || action === "removeTag") {
    const tag = value.trim().slice(0, 40);
    if (!tag) fail("contacts", "Enter a tag");
    const contacts = await db.crmContact.findMany({
      where: { id: { in: ids } },
      select: { id: true, tags: true },
    });
    for (const contact of contacts) {
      const current = parseTags(contact.tags);
      const next =
        action === "addTag"
          ? Array.from(new Set([...current, tag])).slice(0, 12)
          : current.filter((entry) => entry.toLowerCase() !== tag.toLowerCase());
      await db.crmContact.update({
        where: { id: contact.id },
        data: { tags: JSON.stringify(next) },
      });
    }
  } else if (action === "unsubscribe") {
    await db.crmContact.updateMany({
      where: { id: { in: ids } },
      data: {
        consentEmail: false,
        consentSms: false,
        consentWhatsapp: false,
        unsubscribedAt: new Date(),
      },
    });
  } else if (action === "resubscribe") {
    await db.crmContact.updateMany({
      where: { id: { in: ids } },
      data: {
        consentEmail: true,
        consentSms: true,
        consentWhatsapp: true,
        unsubscribedAt: null,
      },
    });
  } else if (action === "delete") {
    await db.crmContact.deleteMany({ where: { id: { in: ids } } });
  } else {
    fail("contacts", "Choose a bulk action");
  }

  await audit({
    actorId: session.user.id,
    action: "admin.crm.contacts_bulk_updated",
    target: "crm_contacts",
    meta: { action, value, count: ids.length },
  });
  done("contacts", `${ids.length} contact${ids.length === 1 ? "" : "s"} updated`);
}

/* ── Templates ────────────────────────────────────────────────────────── */

function templateFields(formData: FormData) {
  const name = text(formData, "name", 160);
  const channelRaw = text(formData, "channel", 20).toUpperCase();
  const subject = text(formData, "subject", 200);
  const body = text(formData, "body", 4_000);
  if (!name) fail("templates", "Template name is required");
  if (!body) fail("templates", "Template message is required");
  const channel: CrmChannel = isCrmChannel(channelRaw) ? channelRaw : "EMAIL";
  if (channel === "EMAIL" && !subject) fail("templates", "Email templates need a subject");
  return { name, channel, subject, body };
}

export async function createCrmTemplateAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const fields = templateFields(formData);
  const template = await db.crmTemplate.create({
    data: { ...fields, createdById: session.user.id },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.template_created",
    target: template.id,
    meta: { name: template.name, channel: template.channel },
  });
  done("templates", `Template “${template.name}” created`);
}

export async function updateCrmTemplateAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const templateId = text(formData, "templateId", 100);
  const template = await db.crmTemplate.findUnique({ where: { id: templateId } });
  if (!template) fail("templates", "Template not found");
  const fields = templateFields(formData);
  await db.crmTemplate.update({ where: { id: template.id }, data: fields });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.template_updated",
    target: template.id,
    meta: { name: fields.name, channel: fields.channel },
  });
  done("templates", `Template “${fields.name}” updated`);
}

export async function deleteCrmTemplateAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const templateId = text(formData, "templateId", 100);
  const template = await db.crmTemplate.findUnique({
    where: { id: templateId },
    select: { id: true, name: true },
  });
  if (!template) fail("templates", "Template not found");
  await db.crmTemplate.delete({ where: { id: template.id } });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.template_deleted",
    target: template.id,
    meta: { name: template.name },
  });
  done("templates", `Template “${template.name}” deleted`);
}

export async function createCampaignFromTemplateAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const templateId = text(formData, "templateId", 100);
  const template = await db.crmTemplate.findUnique({ where: { id: templateId } });
  if (!template) fail("templates", "Template not found");
  const campaign = await db.crmCampaign.create({
    data: {
      name: `${template.name} — ${new Date().toISOString().slice(0, 10)}`,
      channel: template.channel,
      subject: template.subject,
      body: template.body,
      audience: "ALL",
      status: "DRAFT",
      templateId: template.id,
      createdById: session.user.id,
    },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.campaign_created_from_template",
    target: campaign.id,
    meta: { template: template.name, channel: template.channel },
  });
  done("campaigns", `Draft “${campaign.name}” created from template`);
}

/* ── Segments ─────────────────────────────────────────────────────────── */

async function segmentFields(formData: FormData) {
  const name = text(formData, "name", 120);
  const description = text(formData, "description", 300);
  const stages = list(formData, "stages").filter(isCrmStage).slice(0, 10);
  const sources = list(formData, "sources").filter(isCrmSource).slice(0, 10);
  const tags = tagsFromInput(text(formData, "tags", 500));
  const channelRaw = text(formData, "channel", 20).toUpperCase();
  const channel = isCrmChannel(channelRaw) ? channelRaw : undefined;
  const tenantId = text(formData, "tenantId", 100);
  const daysRaw = text(formData, "createdWithinDays", 10);
  const createdWithinDays = daysRaw ? Math.floor(Number(daysRaw)) : undefined;

  if (!name) fail("segments", "Segment name is required");
  if (createdWithinDays !== undefined && (!Number.isFinite(createdWithinDays) || createdWithinDays < 0)) {
    fail("segments", "Created within days must be a positive number");
  }
  if (tenantId) {
    const tenant = await db.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
    if (!tenant) fail("segments", "Workspace not found");
  }

  return {
    name,
    description,
    filters: serializeSegmentFilters({
      ...(stages.length ? { stages } : {}),
      ...(sources.length ? { sources } : {}),
      ...(tags.length ? { tags } : {}),
      ...(channel ? { channel } : {}),
      ...(tenantId ? { tenantId } : {}),
      ...(createdWithinDays !== undefined ? { createdWithinDays } : {}),
    }),
  };
}

export async function createCrmSegmentAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const fields = await segmentFields(formData);
  const existing = await db.crmSegment.findUnique({
    where: { name: fields.name },
    select: { id: true },
  });
  if (existing) fail("segments", "A segment with that name already exists");
  const segment = await db.crmSegment.create({
    data: { ...fields, createdById: session.user.id },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.segment_created",
    target: segment.id,
    meta: { name: segment.name, filters: segment.filters },
  });
  done("segments", `Segment “${segment.name}” created`);
}

export async function updateCrmSegmentAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const segmentId = text(formData, "segmentId", 100);
  const segment = await db.crmSegment.findUnique({ where: { id: segmentId } });
  if (!segment) fail("segments", "Segment not found");
  const fields = await segmentFields(formData);
  if (fields.name !== segment.name) {
    const existing = await db.crmSegment.findUnique({
      where: { name: fields.name },
      select: { id: true },
    });
    if (existing && existing.id !== segment.id) {
      fail("segments", "A segment with that name already exists");
    }
  }
  await db.crmSegment.update({ where: { id: segment.id }, data: fields });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.segment_updated",
    target: segment.id,
    meta: { name: fields.name, filters: fields.filters },
  });
  done("segments", `Segment “${fields.name}” updated`);
}

export async function deleteCrmSegmentAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const segmentId = text(formData, "segmentId", 100);
  const segment = await db.crmSegment.findUnique({
    where: { id: segmentId },
    select: { id: true, name: true },
  });
  if (!segment) fail("segments", "Segment not found");
  const used = await db.crmCampaign.count({ where: { segmentId: segment.id } });
  if (used > 0) fail("segments", "This segment is used by a campaign and cannot be deleted");
  await db.crmSegment.delete({ where: { id: segment.id } });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.segment_deleted",
    target: segment.id,
    meta: { name: segment.name },
  });
  done("segments", `Segment “${segment.name}” deleted`);
}

/* ── Campaigns ────────────────────────────────────────────────────────── */

type CampaignFields = {
  name: string;
  channel: CrmChannel;
  subject: string;
  body: string;
  audience: string;
  audienceValue: string | null;
  segmentId: string | null;
  scheduledAt: Date | null;
};

async function campaignFields(formData: FormData): Promise<CampaignFields> {
  const name = text(formData, "name", 160);
  const channelRaw = text(formData, "channel", 20).toUpperCase();
  const subject = text(formData, "subject", 200);
  const body = text(formData, "body", 4_000);
  const audienceRaw = text(formData, "audience", 20).toUpperCase();
  const audienceValueRaw = text(formData, "audienceValue", 200);
  const segmentIdRaw = text(formData, "segmentId", 100);
  const scheduledRaw = text(formData, "scheduledAt", 40);

  if (!name) fail("campaigns", "Campaign name is required");
  if (!body) fail("campaigns", "Campaign message body is required");
  const channel: CrmChannel = isCrmChannel(channelRaw) ? channelRaw : "EMAIL";
  if (channel === "EMAIL" && !subject) fail("campaigns", "Email campaigns need a subject line");

  const audience = ["ALL", "TAG", "STAGE", "WORKSPACE", "SEGMENT"].includes(audienceRaw)
    ? audienceRaw
    : "ALL";
  let audienceValue: string | null = null;
  let segmentId: string | null = null;

  if (audience === "SEGMENT") {
    if (!segmentIdRaw) fail("campaigns", "Choose a saved segment for this audience");
    const segment = await db.crmSegment.findUnique({
      where: { id: segmentIdRaw },
      select: { id: true },
    });
    if (!segment) fail("campaigns", "Segment not found");
    segmentId = segment.id;
    audienceValue = segment.id;
  } else if (audience !== "ALL") {
    if (!audienceValueRaw) fail("campaigns", "Choose the tag, stage or workspace for this audience");
    if (audience === "STAGE" && !isCrmStage(audienceValueRaw.toUpperCase())) {
      fail("campaigns", "Choose a valid stage");
    }
    audienceValue =
      audience === "STAGE" ? audienceValueRaw.toUpperCase() : audienceValueRaw;
  }

  const scheduledAt = parseDate(scheduledRaw);
  if (scheduledRaw && !scheduledAt) fail("campaigns", "The schedule date is not valid");
  if (scheduledAt && scheduledAt.getTime() < Date.now() + 60_000) {
    fail("campaigns", "Schedule the campaign at least a minute in the future");
  }

  return { name, channel, subject, body, audience, audienceValue, segmentId, scheduledAt };
}

async function queueScheduledCampaign(campaignId: string, tab: string) {
  try {
    const result = await prepareCampaignRecipients(campaignId);
    return result;
  } catch (error) {
    await db.crmCampaign
      .update({
        where: { id: campaignId },
        data: { status: "DRAFT", scheduledAt: null },
      })
      .catch(() => undefined);
    fail(tab, error instanceof Error ? error.message : String(error));
  }
}

export async function createCrmCampaignAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const fields = await campaignFields(formData);
  const campaign = await db.crmCampaign.create({
    data: {
      ...fields,
      status: fields.scheduledAt ? "SCHEDULED" : "DRAFT",
      createdById: session.user.id,
    },
  });

  if (fields.scheduledAt) {
    const queued = await queueScheduledCampaign(campaign.id, "campaigns");
    await audit({
      actorId: session.user.id,
      action: "admin.crm.campaign_scheduled",
      target: campaign.id,
      meta: { name: campaign.name, channel: campaign.channel, audience: campaign.audience, queued: queued.queued },
    });
    done("campaigns", `“${campaign.name}” scheduled for ${fields.scheduledAt.toLocaleString("en-ZA")}`);
  }

  await audit({
    actorId: session.user.id,
    action: "admin.crm.campaign_created",
    target: campaign.id,
    meta: { name: campaign.name, channel: campaign.channel, audience: campaign.audience },
  });
  done("campaigns", `Campaign “${campaign.name}” created`);
}

export async function updateCrmCampaignAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const campaignId = text(formData, "campaignId", 100);
  const campaign = await db.crmCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) fail("campaigns", "Campaign not found");
  if (campaign.status === "SENT" || campaign.status === "SENDING") {
    fail("campaigns", "Sent or sending campaigns cannot be edited");
  }
  const fields = await campaignFields(formData);

  await db.crmCampaignRecipient.deleteMany({ where: { campaignId: campaign.id } });
  await db.crmCampaign.update({
    where: { id: campaign.id },
    data: {
      ...fields,
      status: fields.scheduledAt ? "SCHEDULED" : "DRAFT",
      canceledAt: null,
      sentAt: null,
      totalCount: 0,
      sentCount: 0,
      failedCount: 0,
      openedCount: 0,
      clickedCount: 0,
      unsubscribedCount: 0,
    },
  });

  if (fields.scheduledAt) {
    const queued = await queueScheduledCampaign(campaign.id, "campaigns");
    await audit({
      actorId: session.user.id,
      action: "admin.crm.campaign_updated",
      target: campaign.id,
      meta: { name: fields.name, channel: fields.channel, scheduledAt: fields.scheduledAt, queued: queued.queued },
    });
    done("campaigns", `Campaign “${fields.name}” updated and rescheduled`);
  }

  await audit({
    actorId: session.user.id,
    action: "admin.crm.campaign_updated",
    target: campaign.id,
    meta: { name: fields.name, channel: fields.channel },
  });
  done("campaigns", `Campaign “${fields.name}” updated`);
}

export async function scheduleCrmCampaignAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const campaignId = text(formData, "campaignId", 100);
  const scheduledAt = parseDate(text(formData, "scheduledAt", 40));
  if (!scheduledAt) fail("campaigns", "Choose a valid schedule date");
  if (scheduledAt.getTime() < Date.now() + 60_000) {
    fail("campaigns", "Schedule the campaign at least a minute in the future");
  }
  const campaign = await db.crmCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) fail("campaigns", "Campaign not found");
  if (["SENT", "SENDING", "CANCELED"].includes(campaign.status)) {
    fail("campaigns", "This campaign can no longer be scheduled");
  }

  await db.crmCampaignRecipient.deleteMany({
    where: { campaignId, status: { in: ["PENDING", "SKIPPED"] } },
  });
  await db.crmCampaign.update({
    where: { id: campaignId },
    data: {
      status: "SCHEDULED",
      scheduledAt,
      canceledAt: null,
      sentAt: null,
      totalCount: 0,
      sentCount: 0,
      failedCount: 0,
      openedCount: 0,
      clickedCount: 0,
      unsubscribedCount: 0,
    },
  });
  const queued = await queueScheduledCampaign(campaignId, "campaigns");
  await audit({
    actorId: session.user.id,
    action: "admin.crm.campaign_scheduled",
    target: campaignId,
    meta: { name: campaign.name, scheduledAt, queued: queued.queued },
  });
  done("campaigns", `“${campaign.name}” scheduled for ${scheduledAt.toLocaleString("en-ZA")}`);
}

export async function cancelCrmCampaignAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const campaignId = text(formData, "campaignId", 100);
  const campaign = await db.crmCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) fail("campaigns", "Campaign not found");
  if (campaign.status === "SENT") fail("campaigns", "Sent campaigns cannot be canceled");
  await db.crmCampaignRecipient.deleteMany({
    where: { campaignId, status: { in: ["PENDING", "SKIPPED"] } },
  });
  await db.crmCampaign.update({
    where: { id: campaignId },
    data: { status: "CANCELED", canceledAt: new Date(), scheduledAt: null },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.campaign_canceled",
    target: campaignId,
    meta: { name: campaign.name, previousStatus: campaign.status },
  });
  done("campaigns", `Campaign “${campaign.name}” canceled`);
}

export async function duplicateCrmCampaignAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const campaignId = text(formData, "campaignId", 100);
  const campaign = await db.crmCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) fail("campaigns", "Campaign not found");
  const copy = await db.crmCampaign.create({
    data: {
      name: `${campaign.name} (copy)`.slice(0, 160),
      channel: campaign.channel,
      subject: campaign.subject,
      body: campaign.body,
      audience: campaign.audience,
      audienceValue: campaign.audienceValue,
      segmentId: campaign.segmentId,
      templateId: campaign.templateId,
      status: "DRAFT",
      createdById: session.user.id,
    },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.campaign_duplicated",
    target: copy.id,
    meta: { source: campaign.id, name: copy.name },
  });
  done("campaigns", `Campaign copied as “${copy.name}”`);
}

export async function sendCrmCampaignAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const campaignId = text(formData, "campaignId", 100);
  const campaign = await db.crmCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) fail("campaigns", "Campaign not found");
  if (campaign.status === "SENT") fail("campaigns", "This campaign has already been sent");
  if (campaign.status === "SENDING") fail("campaigns", "This campaign is already sending");
  if (campaign.status === "CANCELED") fail("campaigns", "Canceled campaigns cannot be sent");
  if (campaign.status === "FAILED") fail("campaigns", "Use Retry failed to send this campaign again");

  const result = await dispatchCampaignBatch(campaignId, { limit: 100, force: true }).catch(
    (error) => fail("campaigns", error instanceof Error ? error.message : String(error))
  );
  after(async () => {
    try {
      for (let index = 0; index < 10; index += 1) {
        const next = await dispatchCampaignBatch(campaignId, { limit: 50, force: true });
        if (next.remaining === 0 || next.status !== "SENDING") break;
      }
    } catch (error) {
      await logError("CRM background dispatch failed", {
        campaignId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.campaign_sent",
    target: campaignId,
    meta: {
      name: campaign.name,
      channel: campaign.channel,
      audience: campaign.audience,
      sent: result.sent,
      failed: result.failed,
      remaining: result.remaining,
    },
  });
  done(
    "campaigns",
    result.remaining > 0
      ? `“${campaign.name}” is sending — ${result.sent} sent, ${result.remaining} remaining`
      : `“${campaign.name}” sent to ${result.sent} recipient${result.sent === 1 ? "" : "s"}${
          result.failed ? `, ${result.failed} failed` : ""
        }`
  );
}

export async function sendCrmCampaignTestAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const campaignId = text(formData, "campaignId", 100);
  const to = text(formData, "to", 200);
  if (!to) fail("campaigns", "Enter a test recipient");
  const campaign = await db.crmCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) fail("campaigns", "Campaign not found");
  const channel: CrmChannel = isCrmChannel(campaign.channel) ? campaign.channel : "EMAIL";
  if (channel === "EMAIL" && !isEmail(to)) fail("campaigns", "Enter a valid test email address");

  const sample = {
    name: "Test contact",
    email: channel === "EMAIL" ? to : "test@example.com",
    company: "Your workspace",
  };
  const body = renderMergeFields(campaign.body, sample);
  const subject = renderMergeFields(campaign.subject || campaign.name, sample);

  try {
    if (channel === "EMAIL") {
      await sendEmail({ to, subject, body, kind: "MARKETING_TEST" });
    } else if (channel === "SMS") {
      const result = await sendSms({ to, body });
      if (result.status !== "SENT") throw new Error(result.error ?? "SMS test failed");
    } else {
      const result = await sendWhatsApp({ to, body });
      if (result.status !== "SENT") throw new Error(result.error ?? "WhatsApp test failed");
    }
  } catch (error) {
    fail("campaigns", error instanceof Error ? error.message : String(error));
  }

  await audit({
    actorId: session.user.id,
    action: "admin.crm.campaign_test_sent",
    target: campaignId,
    meta: { channel, to },
  });
  done("campaigns", `Test ${channel.toLowerCase()} sent to ${to}`);
}

export async function retryCrmCampaignAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const campaignId = text(formData, "campaignId", 100);
  const campaign = await db.crmCampaign.findUnique({
    where: { id: campaignId },
    select: { id: true, name: true },
  });
  if (!campaign) fail("campaigns", "Campaign not found");

  const reset = await retryFailedCampaign(campaignId).catch((error) =>
    fail("campaigns", error instanceof Error ? error.message : String(error))
  );
  after(async () => {
    try {
      for (let index = 0; index < 10; index += 1) {
        const next = await dispatchCampaignBatch(campaignId, { limit: 50, force: true });
        if (next.remaining === 0 || next.status !== "SENDING") break;
      }
    } catch (error) {
      await logError("CRM retry dispatch failed", {
        campaignId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.campaign_retried",
    target: campaignId,
    meta: { name: campaign.name, reset: reset.reset },
  });
  done("campaigns", `Retrying ${reset.reset} failed recipient${reset.reset === 1 ? "" : "s"}`);
}

export async function refreshCrmAudienceAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const campaignId = text(formData, "campaignId", 100);
  const campaign = await db.crmCampaign.findUnique({
    where: { id: campaignId },
    select: { id: true, name: true, status: true },
  });
  if (!campaign) fail("campaigns", "Campaign not found");
  if (["SENT", "SENDING", "CANCELED"].includes(campaign.status)) {
    fail("campaigns", "This campaign can no longer refresh its audience");
  }
  const result = await prepareCampaignRecipients(campaignId).catch((error) =>
    fail("campaigns", error instanceof Error ? error.message : String(error))
  );
  await audit({
    actorId: session.user.id,
    action: "admin.crm.campaign_audience_refreshed",
    target: campaignId,
    meta: { name: campaign.name, queued: result.queued, skipped: result.skipped },
  });
  done(
    "campaigns",
    `Audience refreshed: ${result.queued} recipient${result.queued === 1 ? "" : "s"} queued${
      result.skipped ? `, ${result.skipped} skipped` : ""
    }${result.capped ? ` (capped at ${MAX_CAMPAIGN_RECIPIENTS})` : ""}`
  );
}

export async function deleteCrmCampaignAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.crm.manage");
  const campaignId = text(formData, "campaignId", 100);
  const campaign = await db.crmCampaign.findUnique({
    where: { id: campaignId },
    select: { id: true, name: true, status: true },
  });
  if (!campaign) fail("campaigns", "Campaign not found");
  if (campaign.status === "SENDING") fail("campaigns", "A campaign is currently sending");

  await db.crmCampaign.delete({ where: { id: campaign.id } });
  await audit({
    actorId: session.user.id,
    action: "admin.crm.campaign_deleted",
    target: campaign.id,
    meta: { name: campaign.name },
  });
  done("campaigns", `Campaign “${campaign.name}” deleted`);
}
