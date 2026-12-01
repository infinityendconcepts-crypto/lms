import {
  CRM_CHANNELS,
  CRM_SOURCES,
  CRM_STAGES,
  parseSegmentFilters,
  parseTags,
} from "@/lib/crm";

const STAGE_LABELS: Record<string, string> = {
  LEAD: "Lead",
  QUALIFIED: "Qualified",
  CUSTOMER: "Customer",
  PARTNER: "Partner",
  CHURNED: "Churned",
};

const SOURCE_LABELS: Record<string, string> = {
  MANUAL: "Manual",
  WEBSITE: "Website",
  REFERRAL: "Referral",
  EVENT: "Event",
  IMPORT: "Import",
  WORKSPACE: "Workspace",
};

const CHANNEL_LABELS: Record<string, string> = {
  EMAIL: "Email",
  SMS: "SMS",
  WHATSAPP: "WhatsApp",
};

export function channelLabel(channel: string) {
  return CHANNEL_LABELS[channel] ?? channel;
}

export function stageLabel(stage: string) {
  return STAGE_LABELS[stage] ?? stage;
}

export function sourceLabel(source: string) {
  return SOURCE_LABELS[source] ?? source;
}

export function dateTimeInputValue(date: Date | null | undefined) {
  if (!date) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export type ContactFieldsValue = {
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  jobTitle: string | null;
  stage: string;
  source: string;
  tags: string;
  notes: string | null;
  consentEmail: boolean;
  consentSms: boolean;
  consentWhatsapp: boolean;
};

export function ContactFields({
  contact,
  prefix,
}: {
  contact?: ContactFieldsValue;
  prefix: string;
}) {
  return (
    <>
      <div>
        <label className="label" htmlFor={`${prefix}-name`}>
          Name
        </label>
        <input
          id={`${prefix}-name`}
          name="name"
          className="input"
          defaultValue={contact?.name ?? ""}
          required
          maxLength={120}
        />
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-email`}>
          Email
        </label>
        <input
          id={`${prefix}-email`}
          name="email"
          type="email"
          className="input"
          defaultValue={contact?.email ?? ""}
          maxLength={200}
        />
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-phone`}>
          Phone
        </label>
        <input
          id={`${prefix}-phone`}
          name="phone"
          className="input"
          placeholder="+27 82 000 0000"
          defaultValue={contact?.phone ?? ""}
          maxLength={60}
        />
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-company`}>
          Company / school
        </label>
        <input
          id={`${prefix}-company`}
          name="company"
          className="input"
          defaultValue={contact?.company ?? ""}
          maxLength={160}
        />
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-jobTitle`}>
          Role
        </label>
        <input
          id={`${prefix}-jobTitle`}
          name="jobTitle"
          className="input"
          defaultValue={contact?.jobTitle ?? ""}
          maxLength={120}
        />
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-stage`}>
          Stage
        </label>
        <select
          id={`${prefix}-stage`}
          name="stage"
          className="select"
          defaultValue={contact?.stage ?? "LEAD"}
        >
          {CRM_STAGES.map((stage) => (
            <option key={stage} value={stage}>
              {stageLabel(stage)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-source`}>
          Source
        </label>
        <select
          id={`${prefix}-source`}
          name="source"
          className="select"
          defaultValue={contact?.source ?? "MANUAL"}
        >
          {CRM_SOURCES.map((source) => (
            <option key={source} value={source}>
              {sourceLabel(source)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-tags`}>
          Tags
        </label>
        <input
          id={`${prefix}-tags`}
          name="tags"
          className="input"
          placeholder="school, webinar, high-intent"
          defaultValue={contact ? parseTags(contact.tags).join(", ") : ""}
          maxLength={500}
        />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`${prefix}-notes`}>
          Notes
        </label>
        <textarea
          id={`${prefix}-notes`}
          name="notes"
          rows={2}
          className="textarea text-[12px]"
          defaultValue={contact?.notes ?? ""}
          maxLength={2000}
        />
      </div>
      <div className="flex flex-wrap gap-4 sm:col-span-2">
        <label className="flex items-center gap-2 text-[11px] text-slate-600">
          <input
            type="checkbox"
            name="consentEmail"
            defaultChecked={contact?.consentEmail ?? true}
            className="size-3.5"
          />
          Email consent
        </label>
        <label className="flex items-center gap-2 text-[11px] text-slate-600">
          <input
            type="checkbox"
            name="consentSms"
            defaultChecked={contact?.consentSms ?? true}
            className="size-3.5"
          />
          SMS consent
        </label>
        <label className="flex items-center gap-2 text-[11px] text-slate-600">
          <input
            type="checkbox"
            name="consentWhatsapp"
            defaultChecked={contact?.consentWhatsapp ?? true}
            className="size-3.5"
          />
          WhatsApp consent
        </label>
      </div>
    </>
  );
}

export type CampaignFieldsValue = {
  name: string;
  channel: string;
  subject: string;
  body: string;
  audience: string;
  audienceValue: string | null;
  segmentId?: string | null;
  scheduledAt?: Date | null;
};

export function CampaignFields({
  campaign,
  prefix,
  segments,
  tenants,
  tags,
  includeSchedule = true,
}: {
  campaign?: CampaignFieldsValue;
  prefix: string;
  segments: { id: string; name: string }[];
  tenants: { id: string; name: string }[];
  tags: string[];
  includeSchedule?: boolean;
}) {
  return (
    <>
      <div>
        <label className="label" htmlFor={`${prefix}-name`}>
          Campaign name
        </label>
        <input
          id={`${prefix}-name`}
          name="name"
          className="input"
          defaultValue={campaign?.name ?? ""}
          required
          maxLength={160}
        />
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-channel`}>
          Channel
        </label>
        <select
          id={`${prefix}-channel`}
          name="channel"
          className="select"
          defaultValue={campaign?.channel ?? "EMAIL"}
        >
          {CRM_CHANNELS.map((channel) => (
            <option key={channel} value={channel}>
              {channelLabel(channel)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-subject`}>
          Subject
        </label>
        <input
          id={`${prefix}-subject`}
          name="subject"
          className="input"
          defaultValue={campaign?.subject ?? ""}
          placeholder="Email only"
          maxLength={200}
        />
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-audience`}>
          Audience
        </label>
        <select
          id={`${prefix}-audience`}
          name="audience"
          className="select"
          defaultValue={campaign?.audience ?? "ALL"}
        >
          <option value="ALL">All contacts</option>
          <option value="TAG">Tag</option>
          <option value="STAGE">Stage</option>
          <option value="WORKSPACE">Workspace</option>
          <option value="SEGMENT">Saved segment</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-segmentId`}>
          Saved segment
        </label>
        <select
          id={`${prefix}-segmentId`}
          name="segmentId"
          className="select"
          defaultValue={campaign?.segmentId ?? ""}
        >
          <option value="">Choose only for a saved segment audience</option>
          {segments.map((segment) => (
            <option key={segment.id} value={segment.id}>
              {segment.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-audienceValue`}>
          Tag, stage or workspace
        </label>
        <input
          id={`${prefix}-audienceValue`}
          name="audienceValue"
          className="input"
          list="crm-audience-options"
          defaultValue={
            campaign?.audience === "SEGMENT" ? "" : (campaign?.audienceValue ?? "")
          }
          placeholder="Only needed unless audience is all contacts"
          maxLength={200}
        />
      </div>
      {includeSchedule && (
        <div>
          <label className="label" htmlFor={`${prefix}-scheduledAt`}>
            Schedule
          </label>
          <input
            id={`${prefix}-scheduledAt`}
            name="scheduledAt"
            type="datetime-local"
            className="input"
            defaultValue={dateTimeInputValue(campaign?.scheduledAt)}
          />
          <p className="mt-1 text-[10px] text-slate-400">Leave blank to save as a draft.</p>
        </div>
      )}
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`${prefix}-body`}>
          Message
        </label>
        <textarea
          id={`${prefix}-body`}
          name="body"
          rows={6}
          className="textarea text-[12px]"
          defaultValue={campaign?.body ?? ""}
          placeholder={"Hi {{first_name}},\n\nWe'd love to show you what's new at {{company}}…"}
          required
          maxLength={4000}
        />
        <p className="mt-1 text-[10px] text-slate-400">
          Merge fields: {"{{name}}"}, {"{{first_name}}"}, {"{{email}}"}, {"{{company}}"}. Email
          campaigns also get an unsubscribe footer and open/click tracking.
        </p>
      </div>
      <datalist id="crm-audience-options">
        {CRM_STAGES.map((option) => (
          <option key={option} value={option} />
        ))}
        {tags.map((tag) => (
          <option key={tag} value={tag} />
        ))}
        {tenants.map((tenant) => (
          <option key={tenant.id} value={tenant.id}>
            {tenant.name}
          </option>
        ))}
      </datalist>
    </>
  );
}

export type TemplateFieldsValue = {
  name: string;
  channel: string;
  subject: string;
  body: string;
};

export function TemplateFields({
  template,
  prefix,
}: {
  template?: TemplateFieldsValue;
  prefix: string;
}) {
  return (
    <>
      <div>
        <label className="label" htmlFor={`${prefix}-name`}>
          Template name
        </label>
        <input
          id={`${prefix}-name`}
          name="name"
          className="input"
          defaultValue={template?.name ?? ""}
          required
          maxLength={160}
        />
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-channel`}>
          Channel
        </label>
        <select
          id={`${prefix}-channel`}
          name="channel"
          className="select"
          defaultValue={template?.channel ?? "EMAIL"}
        >
          {CRM_CHANNELS.map((channel) => (
            <option key={channel} value={channel}>
              {channelLabel(channel)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-subject`}>
          Subject
        </label>
        <input
          id={`${prefix}-subject`}
          name="subject"
          className="input"
          defaultValue={template?.subject ?? ""}
          placeholder="Email only"
          maxLength={200}
        />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`${prefix}-body`}>
          Message
        </label>
        <textarea
          id={`${prefix}-body`}
          name="body"
          rows={5}
          className="textarea text-[12px]"
          defaultValue={template?.body ?? ""}
          required
          maxLength={4000}
        />
        <p className="mt-1 text-[10px] text-slate-400">
          Reuse templates when creating campaigns. Merge fields are supported.
        </p>
      </div>
    </>
  );
}

export type SegmentFieldsValue = {
  name: string;
  description: string;
  filters: string;
};

export function SegmentFields({
  segment,
  prefix,
  tenants,
}: {
  segment?: SegmentFieldsValue;
  prefix: string;
  tenants: { id: string; name: string }[];
}) {
  const filters = segment ? parseSegmentFilters(segment.filters) : {};

  return (
    <>
      <div>
        <label className="label" htmlFor={`${prefix}-name`}>
          Segment name
        </label>
        <input
          id={`${prefix}-name`}
          name="name"
          className="input"
          defaultValue={segment?.name ?? ""}
          required
          maxLength={120}
        />
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-description`}>
          Description
        </label>
        <input
          id={`${prefix}-description`}
          name="description"
          className="input"
          defaultValue={segment?.description ?? ""}
          placeholder="Who belongs in this audience?"
          maxLength={300}
        />
      </div>
      <div className="sm:col-span-2">
        <span className="label">Stages</span>
        <div className="flex flex-wrap gap-3">
          {CRM_STAGES.map((stage) => (
            <label key={stage} className="flex items-center gap-2 text-[11px] text-slate-600">
              <input
                type="checkbox"
                name="stages"
                value={stage}
                defaultChecked={filters.stages?.includes(stage) ?? false}
                className="size-3.5"
              />
              {stageLabel(stage)}
            </label>
          ))}
        </div>
      </div>
      <div className="sm:col-span-2">
        <span className="label">Sources</span>
        <div className="flex flex-wrap gap-3">
          {CRM_SOURCES.map((source) => (
            <label key={source} className="flex items-center gap-2 text-[11px] text-slate-600">
              <input
                type="checkbox"
                name="sources"
                value={source}
                defaultChecked={filters.sources?.includes(source) ?? false}
                className="size-3.5"
              />
              {sourceLabel(source)}
            </label>
          ))}
        </div>
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-tags`}>
          Tags
        </label>
        <input
          id={`${prefix}-tags`}
          name="tags"
          className="input"
          placeholder="school, webinar"
          defaultValue={(filters.tags ?? []).join(", ")}
          maxLength={500}
        />
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-channel`}>
          Channel consent
        </label>
        <select
          id={`${prefix}-channel`}
          name="channel"
          className="select"
          defaultValue={filters.channel ?? ""}
        >
          <option value="">Any channel</option>
          {CRM_CHANNELS.map((channel) => (
            <option key={channel} value={channel}>
              {channelLabel(channel)} opted in
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-tenantId`}>
          Workspace
        </label>
        <select
          id={`${prefix}-tenantId`}
          name="tenantId"
          className="select"
          defaultValue={filters.tenantId ?? ""}
        >
          <option value="">Any workspace</option>
          {tenants.map((tenant) => (
            <option key={tenant.id} value={tenant.id}>
              {tenant.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-createdWithinDays`}>
          Added in the last (days)
        </label>
        <input
          id={`${prefix}-createdWithinDays`}
          name="createdWithinDays"
          type="number"
          min={0}
          max={3650}
          className="input"
          defaultValue={filters.createdWithinDays ?? ""}
          placeholder="Any time"
        />
      </div>
    </>
  );
}
