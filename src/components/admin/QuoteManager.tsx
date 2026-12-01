import {
  ArrowRightLeft,
  FileText,
  Plus,
  Send,
  Trash2,
} from "lucide-react";
import type { Quote } from "@prisma/client";
import { Badge, EmptyState, Stat, StatusBadge } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import {
  convertQuoteToInvoiceAction,
  createQuoteAction,
  deleteQuoteAction,
  setQuoteStatusAction,
  updateQuoteAction,
} from "@/lib/actions/quotes";
import { formatDate, formatMoney } from "@/lib/utils";

type QuoteRow = Quote & { tenant: { name: string } | null };

function dateInputValue(date: Date | null) {
  return date ? date.toISOString().slice(0, 10) : "";
}

function parseLineItems(raw: string) {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => {
      const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
      return {
        description: String(row.description ?? ""),
        quantity: Number(row.quantity ?? 1),
        unitPrice: Number(row.unitPrice ?? 0),
      };
    });
  } catch {
    return [];
  }
}

export function QuoteManager({
  quotes,
  tenants,
  canManage,
}: {
  quotes: QuoteRow[];
  tenants: { id: string; name: string }[];
  canManage: boolean;
}) {
  const draft = quotes.filter((quote) => quote.status === "DRAFT").length;
  const accepted = quotes.filter((quote) => quote.status === "ACCEPTED").length;
  const open = quotes.filter((quote) => ["DRAFT", "SENT"].includes(quote.status)).length;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Total quotes" value={quotes.length} hint="All quote statuses" icon={<FileText className="size-4" />} />
        <Stat label="Open quotes" value={open} hint={`${draft} draft · ${open - draft} sent`} icon={<Send className="size-4" />} />
        <Stat label="Accepted" value={accepted} hint="Ready to convert to invoices" icon={<ArrowRightLeft className="size-4" />} />
      </div>

      {canManage && (
        <details className="card overflow-hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <Plus className="size-4 text-brand-500" /> Create a quote
            </span>
            <Badge tone="brand">New</Badge>
          </summary>
          <form action={createQuoteAction} className="grid gap-3 border-t border-slate-100 bg-slate-50/60 p-5 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="label" htmlFor="new-quote-number">Quote number</label>
              <input id="new-quote-number" name="quoteNumber" className="input font-mono uppercase" placeholder="Generated automatically" maxLength={80} />
            </div>
            <div>
              <label className="label" htmlFor="new-quote-title">Title</label>
              <input id="new-quote-title" name="title" className="input" placeholder="Proposal / service quote" maxLength={120} />
            </div>
            <div>
              <label className="label" htmlFor="new-quote-customer">Customer</label>
              <input id="new-quote-customer" name="customer" className="input" placeholder="Customer name" maxLength={200} />
            </div>
            <div>
              <label className="label" htmlFor="new-quote-email">Customer email</label>
              <input id="new-quote-email" name="customerEmail" type="email" className="input" placeholder="Optional" maxLength={200} />
            </div>
            <div>
              <label className="label" htmlFor="new-quote-tenant">Workspace</label>
              <select id="new-quote-tenant" name="tenantId" className="select">
                <option value="">No workspace</option>
                {tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="new-quote-amount">Amount</label>
              <input id="new-quote-amount" name="amount" type="number" min="0" step="0.01" className="input" required />
            </div>
            <div>
              <label className="label" htmlFor="new-quote-currency">Currency</label>
              <input id="new-quote-currency" name="currency" className="input uppercase" defaultValue="ZAR" maxLength={3} required />
            </div>
            <div>
              <label className="label" htmlFor="new-quote-status">Status</label>
              <select id="new-quote-status" name="status" className="select" defaultValue="DRAFT">
                <option value="DRAFT">Draft</option>
                <option value="SENT">Sent</option>
                <option value="ACCEPTED">Accepted</option>
                <option value="DECLINED">Declined</option>
                <option value="EXPIRED">Expired</option>
                <option value="VOID">Void</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="new-quote-valid">Valid until</label>
              <input id="new-quote-valid" name="validUntil" type="date" className="input" />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="label" htmlFor="new-quote-items">Line items (JSON)</label>
              <textarea id="new-quote-items" name="lineItems" rows={3} className="textarea font-mono text-[11px]" placeholder='[{"description":"Implementation","quantity":1,"unitPrice":5000}]' maxLength={20000} />
              <p className="mt-1 text-[10px] text-slate-400">Optional. When provided, amount is calculated from line items.</p>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="label" htmlFor="new-quote-notes">Notes</label>
              <textarea id="new-quote-notes" name="notes" rows={2} className="textarea text-[12px]" maxLength={2000} />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <SubmitButton pendingText="Creating quote…">Create quote</SubmitButton>
            </div>
          </form>
        </details>
      )}

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <h3 className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <FileText className="size-4 text-brand-500" /> Quotes
          </h3>
          <Badge tone={open ? "amber" : "slate"}>{open} open</Badge>
        </div>
        {quotes.length === 0 ? (
          <EmptyState icon={<FileText className="size-5" />} title="No quotes yet" description="Create a quote to track proposals before invoicing." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Quote</th>
                  <th>Customer</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Valid until</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {quotes.map((quote) => {
                  const items = parseLineItems(quote.lineItems);
                  return (
                    <tr key={quote.id}>
                      <td>
                        <p className="font-mono text-[11px] font-semibold text-slate-800">{quote.quoteNumber}</p>
                        <p className="max-w-[180px] truncate text-[10px] text-slate-400" title={quote.title}>{quote.title}</p>
                      </td>
                      <td>
                        <p className="text-[11px] font-medium text-slate-700">{quote.tenant?.name ?? quote.customer ?? "—"}</p>
                        {quote.customerEmail && <p className="text-[10px] text-slate-400">{quote.customerEmail}</p>}
                      </td>
                      <td className="text-[11px] text-slate-700">{formatMoney(quote.amount, quote.currency)}</td>
                      <td><StatusBadge status={quote.status} /></td>
                      <td className="text-[11px] text-slate-500">{formatDate(quote.validUntil)}</td>
                      <td>
                        {canManage ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {quote.status === "DRAFT" && (
                              <form action={setQuoteStatusAction}>
                                <input type="hidden" name="quoteId" value={quote.id} />
                                <input type="hidden" name="status" value="SENT" />
                                <SubmitButton variant="ghost" className="btn-sm" pendingText="…">Mark sent</SubmitButton>
                              </form>
                            )}
                            {quote.status !== "VOID" && (
                              <form action={convertQuoteToInvoiceAction}>
                                <input type="hidden" name="quoteId" value={quote.id} />
                                <SubmitButton variant="ghost" className="btn-sm" pendingText="…" confirm={`Convert ${quote.quoteNumber} to an invoice?`}>
                                  To invoice
                                </SubmitButton>
                              </form>
                            )}
                            <details className="relative">
                              <summary className="btn-ghost btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">Edit</summary>
                              <form action={updateQuoteAction} className="absolute right-0 z-20 mt-2 w-96 max-w-[calc(100vw-3rem)] space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
                                <input type="hidden" name="quoteId" value={quote.id} />
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label className="label" htmlFor={`quote-number-${quote.id}`}>Quote number</label>
                                    <input id={`quote-number-${quote.id}`} name="quoteNumber" className="input font-mono uppercase" defaultValue={quote.quoteNumber} maxLength={80} />
                                  </div>
                                  <div>
                                    <label className="label" htmlFor={`quote-status-${quote.id}`}>Status</label>
                                    <select id={`quote-status-${quote.id}`} name="status" className="select" defaultValue={quote.status}>
                                      <option value="DRAFT">Draft</option>
                                      <option value="SENT">Sent</option>
                                      <option value="ACCEPTED">Accepted</option>
                                      <option value="DECLINED">Declined</option>
                                      <option value="EXPIRED">Expired</option>
                                      <option value="VOID">Void</option>
                                    </select>
                                  </div>
                                </div>
                                <div>
                                  <label className="label" htmlFor={`quote-title-${quote.id}`}>Title</label>
                                  <input id={`quote-title-${quote.id}`} name="title" className="input" defaultValue={quote.title} maxLength={120} />
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label className="label" htmlFor={`quote-customer-${quote.id}`}>Customer</label>
                                    <input id={`quote-customer-${quote.id}`} name="customer" className="input" defaultValue={quote.customer ?? ""} maxLength={200} />
                                  </div>
                                  <div>
                                    <label className="label" htmlFor={`quote-email-${quote.id}`}>Email</label>
                                    <input id={`quote-email-${quote.id}`} name="customerEmail" type="email" className="input" defaultValue={quote.customerEmail ?? ""} maxLength={200} />
                                  </div>
                                </div>
                                <div>
                                  <label className="label" htmlFor={`quote-tenant-${quote.id}`}>Workspace</label>
                                  <select id={`quote-tenant-${quote.id}`} name="tenantId" className="select" defaultValue={quote.tenantId ?? ""}>
                                    <option value="">No workspace</option>
                                    {tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
                                  </select>
                                </div>
                                <div className="grid grid-cols-3 gap-2">
                                  <div>
                                    <label className="label" htmlFor={`quote-amount-${quote.id}`}>Amount</label>
                                    <input id={`quote-amount-${quote.id}`} name="amount" type="number" min="0" step="0.01" className="input" defaultValue={quote.amount} />
                                  </div>
                                  <div>
                                    <label className="label" htmlFor={`quote-currency-${quote.id}`}>Currency</label>
                                    <input id={`quote-currency-${quote.id}`} name="currency" className="input uppercase" defaultValue={quote.currency} maxLength={3} />
                                  </div>
                                  <div>
                                    <label className="label" htmlFor={`quote-valid-${quote.id}`}>Valid until</label>
                                    <input id={`quote-valid-${quote.id}`} name="validUntil" type="date" className="input" defaultValue={dateInputValue(quote.validUntil)} />
                                  </div>
                                </div>
                                <div>
                                  <label className="label" htmlFor={`quote-items-${quote.id}`}>Line items (JSON)</label>
                                  <textarea id={`quote-items-${quote.id}`} name="lineItems" rows={3} className="textarea font-mono text-[11px]" defaultValue={items.length ? JSON.stringify(items, null, 2) : ""} maxLength={20000} />
                                </div>
                                <div>
                                  <label className="label" htmlFor={`quote-notes-${quote.id}`}>Notes</label>
                                  <textarea id={`quote-notes-${quote.id}`} name="notes" rows={2} className="textarea text-[12px]" defaultValue={quote.notes ?? ""} maxLength={2000} />
                                </div>
                                <SubmitButton className="w-full" pendingText="Saving…">Save quote</SubmitButton>
                              </form>
                            </details>
                            <form action={deleteQuoteAction}>
                              <input type="hidden" name="quoteId" value={quote.id} />
                              <SubmitButton variant="ghost" className="btn-sm px-1.5 text-rose-500" confirm={`Delete quote ${quote.quoteNumber}?`} pendingText="…">
                                <Trash2 className="size-3.5" />
                              </SubmitButton>
                            </form>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Read only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
