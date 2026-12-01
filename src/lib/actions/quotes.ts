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

const QUOTE_STATUSES = ["DRAFT", "SENT", "ACCEPTED", "DECLINED", "EXPIRED", "VOID"] as const;
type QuoteStatus = (typeof QUOTE_STATUSES)[number];

async function requireQuoteAccess() {
  const { session, access } = await requirePlatformAdmin();
  if (
    !hasPlatformPermission(access.permissions, "platform.finance.manage") &&
    !hasPlatformPermission(access.permissions, "platform.invoices.manage")
  ) {
    redirect(`/admin/dashboard?denied=${encodeURIComponent("platform.finance.manage")}`);
  }
  return session;
}

function text(formData: FormData, key: string, max = 500) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function fail(message: string): never {
  redirect(`/admin/finance?tab=quotes&error=${encodeURIComponent(message)}`);
}

function done(message: string): never {
  revalidatePath("/admin/finance");
  revalidatePath("/admin/reports");
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/logs");
  redirect(`/admin/finance?tab=quotes&saved=${encodeURIComponent(message)}`);
}

async function nextQuoteNumber() {
  const stamp = new Date().toISOString().slice(0, 7).replace("-", "");
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const suffix = randomInt(100000, 999999).toString();
    const candidate = `QUO-${stamp}-${suffix}`;
    const existing = await db.quote.findUnique({
      where: { quoteNumber: candidate },
      select: { id: true },
    });
    if (!existing) return candidate;
  }
  return `QUO-${stamp}-${Date.now().toString(36).toUpperCase()}`;
}

function optionalDate(formData: FormData, key: string, label: string) {
  const raw = text(formData, key, 40);
  if (!raw) return null;
  const parsed = new Date(raw.length === 10 ? `${raw}T12:00:00` : raw);
  if (Number.isNaN(parsed.getTime())) fail(`${label} is not a valid date`);
  return parsed;
}

function parseLineItems(raw: string) {
  if (!raw) return [] as { description: string; quantity: number; unitPrice: number }[];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    fail("Line items must be valid JSON");
  }
  if (!Array.isArray(parsed)) fail("Line items must be a list");
  return parsed
    .slice(0, 50)
    .map((item) => {
      const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
      const description = String(row.description ?? "").trim().slice(0, 200);
      const quantity = Number(row.quantity ?? 1);
      const unitPrice = Number(row.unitPrice ?? 0);
      if (!description) return null;
      if (!Number.isFinite(quantity) || quantity <= 0) fail("Line item quantity must be greater than zero");
      if (!Number.isFinite(unitPrice) || unitPrice < 0) fail("Line item unit price must be zero or more");
      return { description, quantity, unitPrice };
    })
    .filter((item): item is { description: string; quantity: number; unitPrice: number } => Boolean(item));
}

async function quoteInput(formData: FormData, quoteNumber: string) {
  const title = text(formData, "title", 120) || "Quote";
  const customer = text(formData, "customer", 200);
  const customerEmail = text(formData, "customerEmail", 200).toLowerCase();
  const amount = Number(text(formData, "amount", 30));
  const currency = text(formData, "currency", 10).toUpperCase() || "ZAR";
  const rawStatus = text(formData, "status", 20).toUpperCase();
  const status: QuoteStatus = QUOTE_STATUSES.includes(rawStatus as QuoteStatus)
    ? (rawStatus as QuoteStatus)
    : "DRAFT";
  const tenantId = text(formData, "tenantId", 100) || null;
  const validUntil = optionalDate(formData, "validUntil", "Valid until");
  const notes = text(formData, "notes", 2_000);
  const lineItems = parseLineItems(text(formData, "lineItems", 20_000));

  if (!Number.isFinite(amount) || amount < 0) fail("Quote amount must be zero or more");
  if (!/^[A-Z]{3}$/.test(currency)) fail("Currency must be a three-letter code");
  if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    fail("Customer email is not valid");
  }
  if (tenantId) {
    const tenant = await db.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
    if (!tenant) fail("Workspace not found");
  }

  const computedAmount =
    lineItems.length > 0
      ? lineItems.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0)
      : amount;

  return {
    quoteNumber,
    tenantId,
    title,
    customer: customer || null,
    customerEmail: customerEmail || null,
    amount: computedAmount,
    currency,
    status,
    validUntil,
    acceptedAt: status === "ACCEPTED" ? new Date() : null,
    notes: notes || null,
    lineItems: JSON.stringify(lineItems),
  };
}

export async function createQuoteAction(formData: FormData) {
  const session = await requireQuoteAccess();
  const requestedNumber = text(formData, "quoteNumber", 80).toUpperCase();
  const quoteNumber = requestedNumber || (await nextQuoteNumber());
  const existing = await db.quote.findUnique({ where: { quoteNumber }, select: { id: true } });
  if (existing) fail("That quote number is already in use");

  const input = await quoteInput(formData, quoteNumber);
  const quote = await db.quote.create({
    data: { ...input, createdById: session.user.id },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.quote.created",
    target: quote.quoteNumber,
    meta: { amount: quote.amount, currency: quote.currency, status: quote.status },
  });
  done(`Quote ${quote.quoteNumber} created`);
}

export async function updateQuoteAction(formData: FormData) {
  const session = await requireQuoteAccess();
  const quoteId = text(formData, "quoteId", 100);
  const quote = await db.quote.findUnique({ where: { id: quoteId } });
  if (!quote) fail("Quote not found");

  const requestedNumber = text(formData, "quoteNumber", 80).toUpperCase() || quote.quoteNumber;
  if (requestedNumber !== quote.quoteNumber) {
    const existing = await db.quote.findUnique({
      where: { quoteNumber: requestedNumber },
      select: { id: true },
    });
    if (existing && existing.id !== quote.id) fail("That quote number is already in use");
  }

  const input = await quoteInput(formData, requestedNumber);
  const acceptedAt =
    input.status === "ACCEPTED" ? quote.acceptedAt ?? input.acceptedAt ?? new Date() : null;
  await db.quote.update({ where: { id: quote.id }, data: { ...input, acceptedAt } });
  await audit({
    actorId: session.user.id,
    action: "admin.quote.updated",
    target: requestedNumber,
    meta: { amount: input.amount, status: input.status },
  });
  done(`Quote ${requestedNumber} updated`);
}

export async function setQuoteStatusAction(formData: FormData) {
  const session = await requireQuoteAccess();
  const quoteId = text(formData, "quoteId", 100);
  const rawStatus = text(formData, "status", 20).toUpperCase();
  if (!QUOTE_STATUSES.includes(rawStatus as QuoteStatus)) fail("Unknown quote status");
  const quote = await db.quote.findUnique({
    where: { id: quoteId },
    select: { id: true, quoteNumber: true, status: true, acceptedAt: true },
  });
  if (!quote) fail("Quote not found");
  const status = rawStatus as QuoteStatus;
  await db.quote.update({
    where: { id: quote.id },
    data: {
      status,
      acceptedAt: status === "ACCEPTED" ? quote.acceptedAt ?? new Date() : null,
    },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.quote.status_changed",
    target: quote.quoteNumber,
    meta: { from: quote.status, to: status },
  });
  done(`${quote.quoteNumber} marked ${status.toLowerCase()}`);
}

export async function convertQuoteToInvoiceAction(formData: FormData) {
  const session = await requireQuoteAccess();
  const quoteId = text(formData, "quoteId", 100);
  const quote = await db.quote.findUnique({ where: { id: quoteId } });
  if (!quote) fail("Quote not found");
  if (quote.status === "VOID") fail("Voided quotes cannot be converted");

  const stamp = new Date().toISOString().slice(0, 7).replace("-", "");
  let invoiceNumber = `INV-${stamp}-Q${randomInt(100000, 999999)}`;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const exists = await db.invoice.findUnique({ where: { invoiceNumber }, select: { id: true } });
    if (!exists) break;
    invoiceNumber = `INV-${stamp}-Q${randomInt(100000, 999999)}`;
  }

  const invoice = await db.invoice.create({
    data: {
      invoiceNumber,
      tenantId: quote.tenantId,
      title: quote.title,
      customer: quote.customer,
      amount: quote.amount,
      currency: quote.currency,
      status: "UNPAID",
      dueAt: quote.validUntil,
      notes: [quote.notes, `Converted from quote ${quote.quoteNumber}`].filter(Boolean).join("\n\n"),
      createdById: session.user.id,
    },
  });
  if (quote.status !== "ACCEPTED") {
    await db.quote.update({
      where: { id: quote.id },
      data: { status: "ACCEPTED", acceptedAt: quote.acceptedAt ?? new Date() },
    });
  }
  await audit({
    actorId: session.user.id,
    action: "admin.quote.converted_to_invoice",
    target: quote.quoteNumber,
    meta: { invoiceNumber: invoice.invoiceNumber },
  });
  revalidatePath("/admin/finance");
  redirect(
    `/admin/finance?tab=invoices&saved=${encodeURIComponent(
      `Quote ${quote.quoteNumber} converted to invoice ${invoice.invoiceNumber}`
    )}`
  );
}

export async function deleteQuoteAction(formData: FormData) {
  const session = await requireQuoteAccess();
  const quoteId = text(formData, "quoteId", 100);
  const quote = await db.quote.findUnique({
    where: { id: quoteId },
    select: { id: true, quoteNumber: true },
  });
  if (!quote) fail("Quote not found");
  await db.quote.delete({ where: { id: quote.id } });
  await audit({ actorId: session.user.id, action: "admin.quote.deleted", target: quote.quoteNumber });
  done(`Quote ${quote.quoteNumber} deleted`);
}
