"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { appUrl, sendEmail } from "@/lib/email";
import { notifyUsers } from "@/lib/notify";
import { atLeast, requireTenant } from "@/lib/tenant";
import {
  getPlatformAccess,
  hasPlatformPermission,
  platformUsersWithPermission,
  requirePlatformAdmin,
} from "@/lib/platform-access";

const STATUSES = ["OPEN", "IN_PROGRESS", "WAITING", "RESOLVED", "CLOSED"] as const;
const PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;
const CATEGORIES = ["GENERAL", "BILLING", "TECHNICAL", "ACCOUNT", "COURSE", "OTHER"] as const;

type Status = (typeof STATUSES)[number];
type Priority = (typeof PRIORITIES)[number];

function status(value: string | null | undefined): Status {
  const upper = String(value ?? "").toUpperCase();
  return STATUSES.includes(upper as Status) ? (upper as Status) : "OPEN";
}

function priority(value: string | null | undefined): Priority {
  const upper = String(value ?? "").toUpperCase();
  return PRIORITIES.includes(upper as Priority) ? (upper as Priority) : "NORMAL";
}

function category(value: string | null | undefined) {
  const upper = String(value ?? "").toUpperCase();
  return CATEGORIES.includes(upper as (typeof CATEGORIES)[number])
    ? upper
    : "GENERAL";
}

function clean(value: FormDataEntryValue | null, max = 10_000) {
  return String(value ?? "").trim().slice(0, max);
}

async function emailPlatformAdmins(input: {
  tenantId: string;
  subject: string;
  body: string;
  ticketId: string;
  excludeUserId?: string;
}) {
  const admins = (await platformUsersWithPermission("platform.support.manage"))
    .filter((admin) => admin.id !== input.excludeUserId)
    .map((admin) => ({ email: admin.email }));
  await Promise.all(
    admins.map((admin) =>
      sendEmail({
        to: admin.email,
        subject: input.subject,
        body: [input.body, "", `Open ticket: ${appUrl(`/admin/support?ticket=${input.ticketId}`)}`].join("\n"),
        tenantId: input.tenantId,
        kind: "SUPPORT",
      })
    )
  );
}

async function notifyRequester(input: {
  tenantId: string;
  requesterId: string;
  senderId?: string | null;
  title: string;
  body: string;
  ticketId: string;
}) {
  await notifyUsers({
    tenantId: input.tenantId,
    recipientIds: [input.requesterId],
    senderId: input.senderId ?? null,
    title: input.title,
    body: input.body,
    emailSubject: input.title,
    link: `/dashboard/support?ticket=${input.ticketId}`,
    kind: "SYSTEM",
  });
}

export async function createSupportTicketAction(formData: FormData) {
  const ctx = await requireTenant();
  const subject = clean(formData.get("subject"), 160);
  const body = clean(formData.get("body"));
  if (subject.length < 4 || body.length < 4) {
    redirect("/dashboard/support?error=A+subject+and+message+are+required");
  }

  const ticket = await db.supportTicket.create({
    data: {
      tenantId: ctx.tenant.id,
      requesterId: ctx.user.id,
      subject,
      body,
      category: category(formData.get("category") as string),
      priority: priority(formData.get("priority") as string),
    },
  });
  await db.supportMessage.create({
    data: { ticketId: ticket.id, authorId: ctx.user.id, body },
  });
  await emailPlatformAdmins({
    tenantId: ticket.tenantId,
    subject: `New support ticket: ${ticket.subject}`,
    body: `${ctx.user.name} (${ctx.user.email}) opened a ${ticket.priority.toLowerCase()} ticket for ${ctx.tenant.name}:\n\n${body}`,
    ticketId: ticket.id,
    excludeUserId: ctx.user.isSuperAdmin ? ctx.user.id : undefined,
  });
  await audit({
    tenantId: ctx.tenant.id,
    actorId: ctx.user.id,
    action: "support.ticket_created",
    target: ticket.id,
    meta: { subject: ticket.subject, priority: ticket.priority, category: ticket.category },
  });
  revalidatePath("/admin/support");
  revalidatePath("/dashboard/support");
  redirect(`/dashboard/support?ticket=${ticket.id}&created=1`);
}

export async function replySupportTicketAction(formData: FormData) {
  const ctx = await requireTenant();
  const ticketId = clean(formData.get("ticketId"), 64);
  const body = clean(formData.get("body"));
  if (!ticketId || body.length < 2) {
    redirect("/dashboard/support?error=Write+a+reply+first");
  }

  const ticket = await db.supportTicket.findFirst({
    where: { id: ticketId, tenantId: ctx.tenant.id },
    select: { id: true, tenantId: true, requesterId: true, subject: true, status: true },
  });
  if (!ticket || (ticket.requesterId !== ctx.user.id && !atLeast(ctx.role, "ADMIN"))) {
    redirect("/dashboard/support?error=Ticket+not+found");
  }

  await db.supportMessage.create({
    data: { ticketId: ticket.id, authorId: ctx.user.id, body },
  });
  await db.supportTicket.update({
    where: { id: ticket.id },
    data: { status: ticket.status === "CLOSED" ? "OPEN" : "WAITING", resolvedAt: null },
  });
  await emailPlatformAdmins({
    tenantId: ticket.tenantId,
    subject: `Support reply: ${ticket.subject}`,
    body: `${ctx.user.name} replied to a support ticket:\n\n${body}`,
    ticketId: ticket.id,
    excludeUserId: ctx.user.isSuperAdmin ? ctx.user.id : undefined,
  });
  await audit({
    tenantId: ticket.tenantId,
    actorId: ctx.user.id,
    action: "support.replied",
    target: ticket.id,
  });
  revalidatePath("/admin/support");
  revalidatePath("/dashboard/support");
  redirect(`/dashboard/support?ticket=${ticket.id}&saved=1`);
}

export async function setOwnSupportTicketStatusAction(formData: FormData) {
  const ctx = await requireTenant();
  const ticketId = clean(formData.get("ticketId"), 64);
  const nextStatus = status(formData.get("status") as string);
  if (nextStatus !== "OPEN" && nextStatus !== "CLOSED") {
    redirect("/dashboard/support?error=Invalid+status");
  }

  const ticket = await db.supportTicket.findFirst({
    where: { id: ticketId, tenantId: ctx.tenant.id },
    select: { id: true, tenantId: true, requesterId: true, subject: true },
  });
  if (!ticket || (ticket.requesterId !== ctx.user.id && !atLeast(ctx.role, "ADMIN"))) {
    redirect("/dashboard/support?error=Ticket+not+found");
  }

  await db.supportTicket.update({
    where: { id: ticket.id },
    data: { status: nextStatus, resolvedAt: nextStatus === "CLOSED" ? new Date() : null },
  });
  await emailPlatformAdmins({
    tenantId: ticket.tenantId,
    subject: `Support ticket ${nextStatus === "CLOSED" ? "closed" : "reopened"}: ${ticket.subject}`,
    body: `${ctx.user.name} ${nextStatus === "CLOSED" ? "closed" : "reopened"} this support ticket.`,
    ticketId: ticket.id,
    excludeUserId: ctx.user.isSuperAdmin ? ctx.user.id : undefined,
  });
  await audit({
    tenantId: ticket.tenantId,
    actorId: ctx.user.id,
    action: nextStatus === "CLOSED" ? "support.closed" : "support.reopened",
    target: ticket.id,
  });
  revalidatePath("/admin/support");
  revalidatePath("/dashboard/support");
  redirect(`/dashboard/support?ticket=${ticket.id}&saved=1`);
}

export async function adminReplySupportTicketAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.support.manage");
  const ticketId = clean(formData.get("ticketId"), 64);
  const body = clean(formData.get("body"));
  if (!ticketId || body.length < 2) {
    redirect("/admin/support?error=Write+a+reply+first");
  }

  const ticket = await db.supportTicket.findUnique({
    where: { id: ticketId },
    select: { id: true, tenantId: true, requesterId: true, subject: true, status: true },
  });
  if (!ticket) redirect("/admin/support?error=Ticket+not+found");

  const internal = formData.get("internal") === "on";
  const nextStatus = status(formData.get("status") as string);

  await db.supportMessage.create({
    data: { ticketId: ticket.id, authorId: session.user.id, body, internal },
  });
  await db.supportTicket.update({
    where: { id: ticket.id },
    data: {
      status: nextStatus,
      assignedToId: session.user.id,
      resolvedAt: nextStatus === "RESOLVED" || nextStatus === "CLOSED" ? new Date() : null,
    },
  });

  if (internal) {
    await emailPlatformAdmins({
      tenantId: ticket.tenantId,
      subject: `Internal support note: ${ticket.subject}`,
      body: `${session.user.name} left an internal note:\n\n${body}`,
      ticketId: ticket.id,
      excludeUserId: session.user.id,
    });
  } else {
    await notifyRequester({
      tenantId: ticket.tenantId,
      requesterId: ticket.requesterId,
      senderId: session.user.id,
      title: `Support reply: ${ticket.subject}`,
      body,
      ticketId: ticket.id,
    });
  }

  await audit({
    tenantId: ticket.tenantId,
    actorId: session.user.id,
    action: internal ? "admin.support.internal_note" : "admin.support.replied",
    target: ticket.id,
    meta: { status: nextStatus },
  });
  revalidatePath("/admin/support");
  revalidatePath("/dashboard/support");
  redirect(`/admin/support?ticket=${ticket.id}&saved=1`);
}

export async function adminUpdateSupportTicketAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.support.manage");
  const ticketId = clean(formData.get("ticketId"), 64);
  const nextStatus = status(formData.get("status") as string);
  const nextPriority = priority(formData.get("priority") as string);
  const assignedToId = clean(formData.get("assignedToId"), 64) || null;

  if (assignedToId) {
    const assigneeAccess = await getPlatformAccess(assignedToId);
    if (!hasPlatformPermission(assigneeAccess.permissions, "platform.support.manage")) {
      redirect("/admin/support?error=Assignee+must+have+support+permissions");
    }
  }

  const ticket = await db.supportTicket.findUnique({
    where: { id: ticketId },
    select: { id: true, tenantId: true, requesterId: true, subject: true, status: true, priority: true },
  });
  if (!ticket) redirect("/admin/support?error=Ticket+not+found");

  await db.supportTicket.update({
    where: { id: ticket.id },
    data: {
      status: nextStatus,
      priority: nextPriority,
      assignedToId,
      resolvedAt: nextStatus === "RESOLVED" || nextStatus === "CLOSED" ? new Date() : null,
    },
  });

  if (ticket.status !== nextStatus || ticket.priority !== nextPriority) {
    await notifyRequester({
      tenantId: ticket.tenantId,
      requesterId: ticket.requesterId,
      senderId: session.user.id,
      title: `Support ticket updated: ${ticket.subject}`,
      body: `Status: ${nextStatus.toLowerCase()}\nPriority: ${nextPriority.toLowerCase()}`,
      ticketId: ticket.id,
    });
  }

  await audit({
    tenantId: ticket.tenantId,
    actorId: session.user.id,
    action: "admin.support.updated",
    target: ticket.id,
    meta: { status: nextStatus, priority: nextPriority, assignedToId },
  });
  revalidatePath("/admin/support");
  revalidatePath("/dashboard/support");
  redirect(`/admin/support?ticket=${ticket.id}&saved=1`);
}
