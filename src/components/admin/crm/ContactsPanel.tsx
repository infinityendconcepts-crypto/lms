import Link from "next/link";
import {
  ContactRound,
  Download,
  Mail,
  MessageCircle,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import type { CrmContact } from "@prisma/client";
import { Badge, EmptyState, Stat, StatusBadge } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import {
  bulkUpdateCrmContactsAction,
  createCrmContactAction,
  deleteCrmContactAction,
  importCrmContactsAction,
  importWorkspaceOwnersAction,
} from "@/lib/actions/crm";
import { parseTags } from "@/lib/crm";
import { formatDate } from "@/lib/utils";
import { ContactFields } from "@/components/admin/crm/CrmFields";

type ContactRow = CrmContact & { tenant: { name: string } | null };

export function ContactsPanel({
  contacts,
  totalContacts,
  leadCount,
  customerCount,
  campaignCount,
  q,
  stage,
}: {
  contacts: ContactRow[];
  totalContacts: number;
  leadCount: number;
  customerCount: number;
  campaignCount: number;
  q: string;
  stage: string | null;
}) {
  const tags = Array.from(new Set(contacts.flatMap((contact) => parseTags(contact.tags)))).sort();

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Total contacts"
          value={totalContacts}
          hint="All marketing contacts"
          icon={<ContactRound className="size-4" />}
        />
        <Stat label="Leads" value={leadCount} hint="Not yet qualified" icon={<Users className="size-4" />} />
        <Stat
          label="Customers"
          value={customerCount}
          hint="Active or previous customers"
          icon={<Badge tone="green">CRM</Badge>}
        />
        <Stat label="Campaigns" value={campaignCount} hint="Draft, scheduled and sent" icon={<Mail className="size-4" />} />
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
              {(["LEAD", "QUALIFIED", "CUSTOMER", "PARTNER", "CHURNED"] as const).map((option) => (
                <option key={option} value={option}>
                  {option.charAt(0) + option.slice(1).toLowerCase()}
                </option>
              ))}
            </select>
          </div>
          <button className="btn-secondary btn-sm" type="submit">
            <Search className="size-3.5" /> Search
          </button>
          {(q || stage) && (
            <Link href="/admin/crm?tab=contacts" className="btn-ghost btn-sm">
              Clear
            </Link>
          )}
          <Link href="/api/crm/contacts/export" className="btn-ghost btn-sm ml-auto">
            <Download className="size-3.5" /> Export CSV
          </Link>
        </form>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <details className="card overflow-hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <Plus className="size-4 text-brand-500" /> Add a contact
            </span>
            <Badge tone="brand">New</Badge>
          </summary>
          <form
            action={createCrmContactAction}
            className="grid gap-3 border-t border-slate-100 bg-slate-50/60 p-5 sm:grid-cols-2"
          >
            <ContactFields prefix="new-contact" />
            <div className="sm:col-span-2">
              <SubmitButton pendingText="Adding contact…">Add contact</SubmitButton>
            </div>
          </form>
        </details>

        <details className="card overflow-hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <Upload className="size-4 text-brand-500" /> Import contacts
            </span>
            <Badge tone="slate">CSV</Badge>
          </summary>
          <div className="space-y-3 border-t border-slate-100 bg-slate-50/60 p-5">
            <form action={importWorkspaceOwnersAction}>
              <SubmitButton variant="secondary" className="w-full" pendingText="Syncing…">
                Import workspace owners
              </SubmitButton>
            </form>
            <form action={importCrmContactsAction} className="space-y-3" encType="multipart/form-data">
              <div>
                <label className="label" htmlFor="crm-csv-file">
                  CSV file
                </label>
                <input
                  id="crm-csv-file"
                  type="file"
                  name="file"
                  accept=".csv,text/csv"
                  className="input py-1.5 text-[11px]"
                />
              </div>
              <div>
                <label className="label" htmlFor="crm-csv-text">
                  Or paste CSV
                </label>
                <textarea
                  id="crm-csv-text"
                  name="csv"
                  rows={4}
                  className="textarea text-[11px]"
                  placeholder={"name,email,phone,company,stage,tags\nJane Doe,jane@example.com,+27820000000,Acme,LEAD,school"}
                  maxLength={1_000_000}
                />
              </div>
              <p className="text-[10px] text-slate-500">
                Header row required. Supported columns: name, email, phone, company, jobtitle,
                stage, source, tags, notes, consentemail, consentsms, consentwhatsapp.
              </p>
              <SubmitButton pendingText="Importing…">Import CSV</SubmitButton>
            </form>
          </div>
        </details>
      </div>

      <form id="crm-bulk" action={bulkUpdateCrmContactsAction} className="card p-4">
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="crm-bulk-action">
              Bulk action
            </label>
            <select id="crm-bulk-action" name="bulkAction" className="select" defaultValue="stage">
              <option value="stage">Set stage</option>
              <option value="source">Set source</option>
              <option value="addTag">Add tag</option>
              <option value="removeTag">Remove tag</option>
              <option value="unsubscribe">Unsubscribe from marketing</option>
              <option value="resubscribe">Restore marketing consent</option>
              <option value="delete">Delete contacts</option>
            </select>
          </div>
          <div className="min-w-44 flex-1">
            <label className="label" htmlFor="crm-bulk-value">
              Value
            </label>
            <input
              id="crm-bulk-value"
              name="bulkValue"
              className="input"
              placeholder="Stage, source or tag"
              maxLength={200}
            />
          </div>
          <SubmitButton
            variant="secondary"
            className="btn-sm"
            confirm="Apply this bulk action to the selected contacts?"
            pendingText="Applying…"
          >
            Apply to selected
          </SubmitButton>
        </div>
        <p className="mt-2 text-[10px] text-slate-400">
          Select contacts with the checkboxes below. Bulk actions are capped at 500 contacts.
        </p>
      </form>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <h3 className="text-xs font-bold text-slate-800">Contacts</h3>
          <Badge tone="slate">{contacts.length} shown</Badge>
        </div>
        {contacts.length === 0 ? (
          <EmptyState
            icon={<ContactRound className="size-5" />}
            title="No contacts found"
            description="Add a contact or import a CSV to start marketing."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th className="w-8">
                    <span className="sr-only">Select</span>
                  </th>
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
                      <input
                        type="checkbox"
                        form="crm-bulk"
                        name="contactIds"
                        value={contact.id}
                        className="size-3.5"
                        aria-label={`Select ${contact.name}`}
                      />
                    </td>
                    <td>
                      <Link
                        href={`/admin/crm/contacts/${contact.id}`}
                        className="text-[11px] font-semibold text-slate-800 hover:text-brand-600"
                      >
                        {contact.name}
                      </Link>
                      <p className="text-[10px] text-slate-400">{contact.email ?? "—"}</p>
                      {contact.phone && <p className="text-[10px] text-slate-400">{contact.phone}</p>}
                      {contact.unsubscribedAt && (
                        <p className="mt-1 text-[10px] font-semibold text-rose-500">Unsubscribed</p>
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
                        <MessageCircle
                          className={
                            contact.consentSms ? "size-3.5 text-emerald-500" : "size-3.5 text-slate-300"
                          }
                          aria-label={contact.consentSms ? "SMS consent" : "No SMS consent"}
                        />
                        <span
                          className={
                            contact.consentWhatsapp
                              ? "text-[10px] font-semibold text-emerald-600"
                              : "text-[10px] font-semibold text-slate-300"
                          }
                          aria-label={
                            contact.consentWhatsapp ? "WhatsApp consent" : "No WhatsApp consent"
                          }
                        >
                          WA
                        </span>
                      </div>
                    </td>
                    <td className="text-[11px] text-slate-500">{formatDate(contact.lastContactedAt)}</td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link href={`/admin/crm/contacts/${contact.id}`} className="btn-ghost btn-sm px-1.5">
                          Open
                        </Link>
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

      {tags.length > 0 && (
        <p className="text-[10px] text-slate-400">
          Tags in this view: {tags.map((tag) => `#${tag}`).join(" · ")}
        </p>
      )}
    </div>
  );
}
