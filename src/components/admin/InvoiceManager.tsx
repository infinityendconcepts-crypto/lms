import {
  CheckCircle2,
  CreditCard,
  Plus,
  ReceiptText,
  Trash2,
} from "lucide-react";
import type { Invoice } from "@prisma/client";
import { Badge, EmptyState, Stat, StatusBadge } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import {
  createInvoiceAction,
  deleteInvoiceAction,
  setInvoiceStatusAction,
  updateInvoiceAction,
} from "@/lib/actions/invoices";
import { formatDate, formatMoney } from "@/lib/utils";

type InvoiceRow = Invoice & { tenant: { name: string } | null };

function dateInputValue(date: Date | null) {
  return date ? date.toISOString().slice(0, 10) : "";
}

export function InvoiceManager({
  invoices,
  tenants,
  canManage,
}: {
  invoices: InvoiceRow[];
  tenants: { id: string; name: string }[];
  canManage: boolean;
}) {
  const unpaid = invoices.filter((invoice) => invoice.status === "UNPAID").length;
  const paid = invoices.filter((invoice) => invoice.status === "PAID").length;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="Total invoices"
          value={invoices.length}
          hint="Most recently created first"
          icon={<ReceiptText className="size-4" />}
        />
        <Stat
          label="Unpaid"
          value={unpaid}
          hint="Awaiting payment confirmation"
          icon={<CreditCard className="size-4" />}
        />
        <Stat
          label="Paid"
          value={paid}
          hint="Confirmed and settled"
          icon={<CheckCircle2 className="size-4" />}
        />
      </div>

      {canManage && (
        <details className="card overflow-hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <Plus className="size-4 text-brand-500" /> Create an invoice
            </span>
            <Badge tone="brand">New</Badge>
          </summary>
          <form
            action={createInvoiceAction}
            className="grid gap-3 border-t border-slate-100 bg-slate-50/60 p-5 sm:grid-cols-2 lg:grid-cols-3"
          >
            <div>
              <label className="label" htmlFor="new-invoice-number">
                Invoice number
              </label>
              <input
                id="new-invoice-number"
                name="invoiceNumber"
                className="input font-mono uppercase"
                placeholder="Generated automatically"
                maxLength={80}
              />
            </div>
            <div>
              <label className="label" htmlFor="new-invoice-title">
                Title
              </label>
              <input
                id="new-invoice-title"
                name="title"
                className="input"
                placeholder="Platform services"
                maxLength={120}
              />
            </div>
            <div>
              <label className="label" htmlFor="new-invoice-customer">
                Customer / contact
              </label>
              <input
                id="new-invoice-customer"
                name="customer"
                className="input"
                placeholder="Optional"
                maxLength={200}
              />
            </div>
            <div>
              <label className="label" htmlFor="new-invoice-tenant">
                Workspace
              </label>
              <select id="new-invoice-tenant" name="tenantId" className="select">
                <option value="">No workspace</option>
                {tenants.map((tenant) => (
                  <option key={tenant.id} value={tenant.id}>
                    {tenant.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="new-invoice-amount">
                Amount
              </label>
              <input
                id="new-invoice-amount"
                name="amount"
                type="number"
                min="0.01"
                step="0.01"
                className="input"
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="new-invoice-currency">
                Currency
              </label>
              <input
                id="new-invoice-currency"
                name="currency"
                className="input uppercase"
                defaultValue="ZAR"
                maxLength={3}
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="new-invoice-status">
                Status
              </label>
              <select id="new-invoice-status" name="status" className="select" defaultValue="UNPAID">
                <option value="UNPAID">Unpaid</option>
                <option value="PAID">Paid</option>
                <option value="VOID">Void</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="new-invoice-due">
                Due date
              </label>
              <input id="new-invoice-due" name="dueAt" type="date" className="input" />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="label" htmlFor="new-invoice-notes">
                Notes
              </label>
              <textarea
                id="new-invoice-notes"
                name="notes"
                rows={2}
                className="textarea text-[12px]"
                maxLength={1000}
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <SubmitButton pendingText="Creating invoice…">Create invoice</SubmitButton>
            </div>
          </form>
        </details>
      )}

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <h3 className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <ReceiptText className="size-4 text-brand-500" /> Issued invoices
          </h3>
          <Badge tone={unpaid ? "amber" : "slate"}>{unpaid} unpaid</Badge>
        </div>
        {invoices.length === 0 ? (
          <EmptyState
            icon={<ReceiptText className="size-5" />}
            title="No invoices yet"
            description="Create an invoice above to start tracking what is paid and outstanding."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Customer</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Due</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td>
                      <p className="font-mono text-[11px] font-semibold text-slate-800">
                        {invoice.invoiceNumber}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {formatDate(invoice.createdAt, true)}
                      </p>
                    </td>
                    <td>
                      <p className="text-[11px] font-medium text-slate-700">
                        {invoice.tenant?.name ?? invoice.customer ?? "—"}
                      </p>
                      {invoice.tenant && invoice.customer && (
                        <p className="text-[10px] text-slate-400">{invoice.customer}</p>
                      )}
                    </td>
                    <td className="text-[11px] text-slate-700">
                      {formatMoney(invoice.amount, invoice.currency)}
                    </td>
                    <td>
                      <StatusBadge status={invoice.status} />
                    </td>
                    <td className="text-[11px] text-slate-500">{formatDate(invoice.dueAt)}</td>
                    <td>
                      {canManage ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <form action={setInvoiceStatusAction}>
                            <input type="hidden" name="invoiceId" value={invoice.id} />
                            <input
                              type="hidden"
                              name="status"
                              value={invoice.status === "PAID" ? "UNPAID" : "PAID"}
                            />
                            <SubmitButton variant="ghost" className="btn-sm" pendingText="…">
                              {invoice.status === "PAID" ? "Mark unpaid" : "Mark paid"}
                            </SubmitButton>
                          </form>
                          <details className="relative">
                            <summary className="btn-ghost btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                              Edit
                            </summary>
                            <form
                              action={updateInvoiceAction}
                              className="absolute right-0 z-20 mt-2 w-80 space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
                            >
                              <input type="hidden" name="invoiceId" value={invoice.id} />
                              <div>
                                <label className="label" htmlFor={`invoice-number-${invoice.id}`}>
                                  Invoice number
                                </label>
                                <input
                                  id={`invoice-number-${invoice.id}`}
                                  name="invoiceNumber"
                                  className="input font-mono uppercase"
                                  defaultValue={invoice.invoiceNumber}
                                  maxLength={80}
                                />
                              </div>
                              <div>
                                <label className="label" htmlFor={`invoice-title-${invoice.id}`}>
                                  Title
                                </label>
                                <input
                                  id={`invoice-title-${invoice.id}`}
                                  name="title"
                                  className="input"
                                  defaultValue={invoice.title}
                                  maxLength={120}
                                />
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="label" htmlFor={`invoice-amount-${invoice.id}`}>
                                    Amount
                                  </label>
                                  <input
                                    id={`invoice-amount-${invoice.id}`}
                                    name="amount"
                                    type="number"
                                    min="0.01"
                                    step="0.01"
                                    className="input"
                                    defaultValue={invoice.amount}
                                  />
                                </div>
                                <div>
                                  <label className="label" htmlFor={`invoice-currency-${invoice.id}`}>
                                    Currency
                                  </label>
                                  <input
                                    id={`invoice-currency-${invoice.id}`}
                                    name="currency"
                                    className="input uppercase"
                                    defaultValue={invoice.currency}
                                    maxLength={3}
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="label" htmlFor={`invoice-customer-${invoice.id}`}>
                                  Customer
                                </label>
                                <input
                                  id={`invoice-customer-${invoice.id}`}
                                  name="customer"
                                  className="input"
                                  defaultValue={invoice.customer ?? ""}
                                  maxLength={200}
                                />
                              </div>
                              <div>
                                <label className="label" htmlFor={`invoice-tenant-${invoice.id}`}>
                                  Workspace
                                </label>
                                <select
                                  id={`invoice-tenant-${invoice.id}`}
                                  name="tenantId"
                                  className="select"
                                  defaultValue={invoice.tenantId ?? ""}
                                >
                                  <option value="">No workspace</option>
                                  {tenants.map((tenant) => (
                                    <option key={tenant.id} value={tenant.id}>
                                      {tenant.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="label" htmlFor={`invoice-status-${invoice.id}`}>
                                    Status
                                  </label>
                                  <select
                                    id={`invoice-status-${invoice.id}`}
                                    name="status"
                                    className="select"
                                    defaultValue={invoice.status}
                                  >
                                    <option value="UNPAID">Unpaid</option>
                                    <option value="PAID">Paid</option>
                                    <option value="VOID">Void</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="label" htmlFor={`invoice-due-${invoice.id}`}>
                                    Due date
                                  </label>
                                  <input
                                    id={`invoice-due-${invoice.id}`}
                                    name="dueAt"
                                    type="date"
                                    className="input"
                                    defaultValue={dateInputValue(invoice.dueAt)}
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="label" htmlFor={`invoice-notes-${invoice.id}`}>
                                  Notes
                                </label>
                                <textarea
                                  id={`invoice-notes-${invoice.id}`}
                                  name="notes"
                                  rows={2}
                                  className="textarea text-[12px]"
                                  defaultValue={invoice.notes ?? ""}
                                  maxLength={1000}
                                />
                              </div>
                              <SubmitButton className="w-full" pendingText="Saving…">
                                Save invoice
                              </SubmitButton>
                            </form>
                          </details>
                          <form action={deleteInvoiceAction}>
                            <input type="hidden" name="invoiceId" value={invoice.id} />
                            <SubmitButton
                              variant="ghost"
                              className="btn-sm px-1.5 text-rose-500"
                              confirm={`Delete invoice ${invoice.invoiceNumber}?`}
                              pendingText="…"
                            >
                              <Trash2 className="size-3.5" />
                            </SubmitButton>
                          </form>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Read only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
