import Link from "next/link";
import {
  ContactRound,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  Send,
  Trash2,
  Users,
} from "lucide-react";
import { db } from "@/lib/db";
import { ActionNotice } from "@/components/admin/ActionNotice";
import { SubmitButton } from "@/components/SubmitButton";
import { Badge, EmptyState, PageHeader, Stat, StatusBadge, Tabs } from "@/components/ui";
import {
  createCrmCampaignAction,
  createCrmContactAction,
  deleteCrmCampaignAction,
  deleteCrmContactAction,
  importWorkspaceOwnersAction,
  sendCrmCampaignAction,
  updateCrmCampaignAction,
  updateCrmContactAction,
} from "@/lib/actions/crm";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { isSmsConfigured, isWhatsAppConfigured } from "@/lib/messaging-config";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "CRM & marketing · Platform admin" };
export const dynamic = "force-dynamic";

const TABS = ["contacts", "campaigns"] as const;
type Tab = (typeof TABS)[number];

const CRM_STAGES = ["LEAD", "QUALIFIED", "CUSTOMER", "PARTNER", "CHURNED"] as const;
const CRM_SOURCES = ["MANUAL", "WEBSITE", "REFERRAL", "EVENT", "IMPORT", "WORKSPACE"] as const;

function tabHref(tab: Tab) {
  return `/admin/crm?tab=${tab}`;
}

function parseTags(raw: string) {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

type ContactFields = {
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

function ContactFields({ contact, prefix }: { contact?: ContactFields; prefix: string }) {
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
              {stage.charAt(0) + stage.slice(1).toLowerCase()}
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
              {source.charAt(0) + source.slice(1).toLowerCase()}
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

type CampaignFields = {
  name: string;
  channel: string;
  subject: string;
  body: string;
  audience: string;
  audienceValue: string | null;
};

function CampaignFields({ campaign, prefix }: { campaign?: CampaignFields; prefix: string }) {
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
          <option value="EMAIL">Email</option>
          <option value="SMS">SMS</option>
          <option value="WHATSAPP">WhatsApp</option>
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
          defaultValue={campaign?.audienceValue ?? ""}
          placeholder="Only needed unless audience is all contacts"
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
          rows={6}
          className="textarea text-[12px]"
          defaultValue={campaign?.body ?? ""}
          placeholder={"Hi {{first_name}},\n\nWe'd love to show you what's new at {{company}}…"}
          required
          maxLength={4000}
        />
        <p className="mt-1 text-[10px] text-slate-400">
          Merge fields: {"{{name}}"}, {"{{first_name}}"}, {"{{email}}"}, {"{{company}}"}.
        </p>
      </div>
    </>
  );
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; tab?: string; q?: string; stage?: string }>;
}) {
  const sp = await searchParams;
  await requirePlatformAdmin("platform.crm.manage");
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "contacts";
  const q = (sp.q ?? "").trim().slice(0, 120);
  const stage = CRM_STAGES.includes(sp.stage as (typeof CRM_STAGES)[number])
    ? sp.stage
    : null;

  const [contacts, campaigns, tenants, totalContacts, leadCount, customerCount, smsReady, whatsappReady] =
    await Promise.all([
      db.crmContact.findMany({
        where: {
          ...(stage ? { stage } : {}),
          ...(q
            ? {
                OR: [
                  { name: { contains: q, mode: "insensitive" as const } },
                  { email: { contains: q, mode: "insensitive" as const } },
                  { phone: { contains: q } },
                  { company: { contains: q, mode: "insensitive" as const } },
                ],
              }
            : {}),
        },
        include: { tenant: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      db.crmCampaign.findMany({
        include: {
          createdBy: { select: { name: true } },
          _count: { select: { recipients: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      db.tenant.findMany({
        select: { id: true, name: true },
        orderBy: { name: "asc" },
        take: 300,
      }),
      db.crmContact.count(),
      db.crmContact.count({ where: { stage: "LEAD" } }),
      db.crmContact.count({ where: { stage: "CUSTOMER" } }),
      isSmsConfigured(),
      isWhatsAppConfigured(),
    ]);

  const tags = Array.from(new Set(contacts.flatMap((contact) => parseTags(contact.tags)))).sort();

  return (
    <div>
      <ActionNotice saved={sp.saved} error={sp.error} />

      <PageHeader
        eyebrow="Platform admin"
        title="CRM & marketing"
        subtitle="Keep leads and customers in one place, then reach them by email, SMS or WhatsApp."
        actions={<Badge tone="brand">{totalContacts} contacts</Badge>}
      />

      <div className="mt-6">
        <Tabs
          items={[
            { href: tabHref("contacts"), label: "Contacts", count: totalContacts },
            { href: tabHref("campaigns"), label: "Campaigns", count: campaigns.length },
          ]}
          current={tabHref(tab)}
        />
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

      {tab === "contacts" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat
              label="Total contacts"
              value={totalContacts}
              hint="All marketing contacts"
              icon={<ContactRound className="size-4" />}
            />
            <Stat
              label="Leads"
              value={leadCount}
              hint="Not yet qualified"
              icon={<Users className="size-4" />}
            />
            <Stat
              label="Customers"
              value={customerCount}
              hint="Active or previous customers"
              icon={<Badge tone="green">CRM</Badge>}
            />
            <Stat
              label="Campaigns"
              value={campaigns.length}
              hint="Draft and sent"
              icon={<Send className="size-4" />}
            />
          </div>

          <div className="card p-4">
            <form method="get" action="/admin/crm" className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="tab" value="contacts" />
              <div className="min-w-48 flex-1">
                <label className="label" htmlFor="crm-search">
                  Search
                </label>
                <input
                  id="crm-search"
                  name="q"
                  className="input"
                  defaultValue={q}
                  placeholder="Name, email, phone or company"
                />
              </div>
              <div>
                <label className="label" htmlFor="crm-stage-filter">
                  Stage
                </label>
                <select id="crm-stage-filter" name="stage" className="select" defaultValue={stage ?? ""}>
                  <option value="">All stages</option>
                  {CRM_STAGES.map((option) => (
                    <option key={option} value={option}>
                      {option.charAt(0) + option.slice(1).toLowerCase()}
                    </option>
                  ))}
                </select>
              </div>
              <button className="btn-secondary btn-sm" type="submit">
                Search
              </button>
              {(q || stage) && (
                <Link href={tabHref("contacts")} className="btn-ghost btn-sm">
                  Clear
                </Link>
              )}
            </form>
          </div>

          <div className="flex flex-wrap gap-2">
            <details className="card w-full overflow-hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <Plus className="size-4 text-brand-500" /> Add a contact
                </span>
                <Badge tone="brand">New</Badge>
              </summary>
              <form
                action={createCrmContactAction}
                className="grid gap-3 border-t border-slate-100 bg-slate-50/60 p-5 sm:grid-cols-2 lg:grid-cols-4"
              >
                <ContactFields prefix="new-contact" />
                <div className="sm:col-span-2 lg:col-span-4">
                  <SubmitButton pendingText="Adding contact…">Add contact</SubmitButton>
                </div>
              </form>
            </details>

            <form action={importWorkspaceOwnersAction}>
              <SubmitButton variant="secondary" className="btn-sm" pendingText="Syncing…">
                Import workspace owners
              </SubmitButton>
            </form>
          </div>

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
              <h3 className="text-xs font-bold text-slate-800">Contacts</h3>
              <Badge tone="slate">{contacts.length} shown</Badge>
            </div>
            {contacts.length === 0 ? (
              <EmptyState
                icon={<ContactRound className="size-5" />}
                title="No contacts found"
                description="Add a contact or import workspace owners to start marketing."
              />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Contact</th>
                      <th>Company</th>
                      <th>Stage</th>
                      <th>Tags</th>
                      <th>Consent</th>
                      <th>Last contacted</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contacts.map((contact) => (
                      <tr key={contact.id}>
                        <td>
                          <p className="text-[11px] font-semibold text-slate-800">{contact.name}</p>
                          <p className="text-[10px] text-slate-400">{contact.email ?? "—"}</p>
                          {contact.phone && (
                            <p className="text-[10px] text-slate-400">{contact.phone}</p>
                          )}
                        </td>
                        <td>
                          <p className="text-[11px] text-slate-600">{contact.company ?? "—"}</p>
                          {contact.tenant && (
                            <p className="text-[10px] text-slate-400">{contact.tenant.name}</p>
                          )}
                        </td>
                        <td>
                          <StatusBadge status={contact.stage} />
                        </td>
                        <td>
                          <div className="flex max-w-48 flex-wrap gap-1">
                            {parseTags(contact.tags).length === 0 ? (
                              <span className="text-[10px] text-slate-400">—</span>
                            ) : (
                              parseTags(contact.tags).map((tag) => (
                                <span
                                  key={tag}
                                  className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600"
                                >
                                  {tag}
                                </span>
                              ))
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="flex items-center gap-1.5">
                            <Mail
                              className={contact.consentEmail ? "size-3.5 text-emerald-500" : "size-3.5 text-slate-300"}
                              aria-label={contact.consentEmail ? "Email consent" : "No email consent"}
                            />
                            <Phone
                              className={contact.consentSms ? "size-3.5 text-emerald-500" : "size-3.5 text-slate-300"}
                              aria-label={contact.consentSms ? "SMS consent" : "No SMS consent"}
                            />
                            <MessageCircle
                              className={
                                contact.consentWhatsapp ? "size-3.5 text-emerald-500" : "size-3.5 text-slate-300"
                              }
                              aria-label={
                                contact.consentWhatsapp ? "WhatsApp consent" : "No WhatsApp consent"
                              }
                            />
                          </div>
                        </td>
                        <td className="text-[11px] text-slate-500">
                          {formatDate(contact.lastContactedAt)}
                        </td>
                        <td>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <details className="relative">
                              <summary className="btn-ghost btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                                Edit
                              </summary>
                              <form
                                action={updateCrmContactAction}
                                className="absolute right-0 z-20 mt-2 w-[28rem] space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
                              >
                                <input type="hidden" name="contactId" value={contact.id} />
                                <div className="grid gap-3 sm:grid-cols-2">
                                  <ContactFields contact={contact} prefix={`contact-${contact.id}`} />
                                </div>
                                <SubmitButton className="w-full" pendingText="Saving…">
                                  Save contact
                                </SubmitButton>
                              </form>
                            </details>
                            <form action={deleteCrmContactAction}>
                              <input type="hidden" name="contactId" value={contact.id} />
                              <SubmitButton
                                variant="ghost"
                                className="btn-sm px-1.5 text-rose-500"
                                confirm={`Delete contact ${contact.name}?`}
                                pendingText="…"
                              >
                                <Trash2 className="size-3.5" />
                              </SubmitButton>
                            </form>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === "campaigns" && (
        <div className="space-y-4">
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
              <Badge tone="brand">Draft</Badge>
            </summary>
            <form
              action={createCrmCampaignAction}
              className="grid gap-3 border-t border-slate-100 bg-slate-50/60 p-5 sm:grid-cols-2"
            >
              <CampaignFields prefix="new-campaign" />
              <div className="sm:col-span-2">
                <SubmitButton pendingText="Creating campaign…">Create campaign</SubmitButton>
              </div>
            </form>
          </details>

          <section className="card overflow-hidden">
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
                {campaigns.map((campaign) => (
                  <div key={campaign.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-slate-900">{campaign.name}</p>
                          <StatusBadge status={campaign.status} />
                          <Badge tone="sky">{campaign.channel}</Badge>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {campaign.audience === "ALL"
                            ? "All contacts"
                            : `${campaign.audience.toLowerCase()} · ${campaign.audienceValue ?? "—"}`}{" "}
                          · created by {campaign.createdBy?.name ?? "—"} ·{" "}
                          {formatDate(campaign.createdAt, true)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-bold text-slate-900">
                          {campaign.status === "SENT"
                            ? `${campaign.sentCount} sent`
                            : campaign.status === "SENDING"
                              ? "Sending…"
                              : `${campaign._count.recipients} prepared`}
                        </p>
                        {campaign.failedCount > 0 && (
                          <p className="text-[10px] text-rose-500">{campaign.failedCount} failed</p>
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
                      {campaign.body.length > 280
                        ? `${campaign.body.slice(0, 280)}…`
                        : campaign.body}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-2">
                      {campaign.status !== "SENT" && campaign.status !== "SENDING" && (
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
                      {campaign.status !== "SENT" && campaign.status !== "SENDING" && (
                        <details className="relative">
                          <summary className="btn-secondary btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                            Edit
                          </summary>
                          <form
                            action={updateCrmCampaignAction}
                            className="absolute right-0 z-20 mt-2 w-[30rem] space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
                          >
                            <input type="hidden" name="campaignId" value={campaign.id} />
                            <CampaignFields campaign={campaign} prefix={`campaign-${campaign.id}`} />
                            <SubmitButton className="w-full" pendingText="Saving…">
                              Save campaign
                            </SubmitButton>
                          </form>
                        </details>
                      )}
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
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
