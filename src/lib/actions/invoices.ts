"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import {
  hasPlatformPermission,
  requirePlatformAdmin,
} from "@/lib/platform-access";

const INVOICE_STATUSES = ["UNPAID", "PAID", "VOID"] as const;
type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

async function requireInvoiceAccess() {
  const { session, access } = await requirePlatformAdmin();
  if (
    !hasPlatformPermission(access.permissions, "platform.invoices.manage") &&
    !hasPlatformPermission(access.permissions, "platform.finance.manage")
  ) {
    redirect(`/admin/dashboard?denied=${encodeURIComponent("platform.invoices.manage")}`);
  }
  return session;
}

function text(formData: FormData, key: string, max = 500) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function fail(message: string): never {
  redirect(
    `/admin/finance?tab=invoices&error=${encodeURIComponent(message)}`
  );
}

function done(message: string): never {
  revalidatePath("/admin/finance");
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/logs");
  redirect(`/admin/finance?tab=invoices&saved=${encodeURIComponent(message)}`);
}

async function nextInvoiceNumber() {
  const stamp = new Date().toISOString().slice(0, 7).replace("-", "");
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const suffix = randomInt(100000, 999999).toString();
    const candidate = `INV-${stamp}-M${suffix}`;
    const existing = await db.invoice.findUnique({
      where: { invoiceNumber: candidate },
      select: { id: true },
    });
    if (!existing) return candidate;
  }
  return `INV-${stamp}-M${Date.now().toString(36).toUpperCase()}`;
}

function optionalDate(formData: FormData, key: string, label: string) {
  const raw = text(formData, key, 40);
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) fail(`${label} is not a valid date`);
  return parsed;
}

async function invoiceInput(formData: FormData, invoiceNumber: string) {
  const title = text(formData, "title", 120) || "Platform services";
  const customer = text(formData, "customer", 200);
  const amount = Number(text(formData, "amount", 30));
  const currency = text(formData, "currency", 10).toUpperCase() || "ZAR";
  const rawStatus = text(formData, "status", 20).toUpperCase();
  const status: InvoiceStatus = INVOICE_STATUSES.includes(rawStatus as InvoiceStatus)
    ? (rawStatus as InvoiceStatus)
    : "UNPAID";
  const tenantId = text(formData, "tenantId", 100) || null;
  const dueAt = optionalDate(formData, "dueAt", "Due date");
  const notes = text(formData, "notes", 1_000);

  if (!Number.isFinite(amount) || amount <= 0) fail("Invoice amount must be greater than zero");
  if (!/^[A-Z]{3}$/.test(currency)) fail("Currency must be a three-letter code");
  if (tenantId) {
    const tenant = await db.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
    if (!tenant) fail("Workspace not found");
  }

  return {
    invoiceNumber,
    tenantId,
    title,
    customer: customer || null,
    amount,
    currency,
    status,
    dueAt,
    paidAt: status === "PAID" ? new Date() : null,
    notes: notes || null,
  };
}

export async function createInvoiceAction(formData: FormData) {
  const session = await requireInvoiceAccess();
  const requestedNumber = text(formData, "invoiceNumber", 80).toUpperCase();
  const invoiceNumber = requestedNumber || (await nextInvoiceNumber());
  const existing = await db.invoice.findUnique({
    where: { invoiceNumber },
    select: { id: true },
  });
  if (existing) fail("That invoice number is already in use");

  const input = await invoiceInput(formData, invoiceNumber);
  const invoice = await db.invoice.create({
    data: { ...input, createdById: session.user.id },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.invoice.created",
    target: invoice.invoiceNumber,
    meta: { amount: invoice.amount, currency: invoice.currency, status: invoice.status },
  });
  done(`Invoice ${invoice.invoiceNumber} created`);
}

export async function updateInvoiceAction(formData: FormData) {
  const session = await requireInvoiceAccess();
  const invoiceId = text(formData, "invoiceId", 100);
  const invoice = await db.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) fail("Invoice not found");

  const requestedNumber = text(formData, "invoiceNumber", 80).toUpperCase() || invoice.invoiceNumber;
  if (requestedNumber !== invoice.invoiceNumber) {
    const existing = await db.invoice.findUnique({
      where: { invoiceNumber: requestedNumber },
      select: { id: true },
    });
    if (existing && existing.id !== invoice.id) fail("That invoice number is already in use");
  }

  const input = await invoiceInput(formData, requestedNumber);
  const paidAt =
    input.status === "PAID"
      ? invoice.paidAt ?? new Date()
      : null;

  await db.invoice.update({
    where: { id: invoice.id },
    data: { ...input, paidAt },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.invoice.updated",
    target: requestedNumber,
    meta: { amount: input.amount, status: input.status },
  });
  done(`Invoice ${requestedNumber} updated`);
}

export async function setInvoiceStatusAction(formData: FormData) {
  const session = await requireInvoiceAccess();
  const invoiceId = text(formData, "invoiceId", 100);
  const rawStatus = text(formData, "status", 20).toUpperCase();
  if (!INVOICE_STATUSES.includes(rawStatus as InvoiceStatus)) fail("Unknown invoice status");

  const invoice = await db.invoice.findUnique({
    where: { id: invoiceId },
    select: { id: true, invoiceNumber: true, status: true, paidAt: true },
  });
  if (!invoice) fail("Invoice not found");

  const status = rawStatus as InvoiceStatus;
  await db.invoice.update({
    where: { id: invoice.id },
    data: {
      status,
      paidAt: status === "PAID" ? invoice.paidAt ?? new Date() : null,
    },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.invoice.status_changed",
    target: invoice.invoiceNumber,
    meta: { from: invoice.status, to: status },
  });
  done(`${invoice.invoiceNumber} marked ${status.toLowerCase()}`);
}

export async function deleteInvoiceAction(formData: FormData) {
  const session = await requireInvoiceAccess();
  const invoiceId = text(formData, "invoiceId", 100);
  const invoice = await db.invoice.findUnique({
    where: { id: invoiceId },
    select: { id: true, invoiceNumber: true },
  });
  if (!invoice) fail("Invoice not found");

  await db.invoice.delete({ where: { id: invoice.id } });
  await audit({
    actorId: session.user.id,
    action: "admin.invoice.deleted",
    target: invoice.invoiceNumber,
  });
  done(`Invoice ${invoice.invoiceNumber} deleted`);
}
