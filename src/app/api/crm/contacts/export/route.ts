import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getPlatformAccess, hasPlatformPermission } from "@/lib/platform-access";
import { parseTags } from "@/lib/crm";
import { formatDate, toCsv } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return new Response("Sign in required", { status: 401 });

  const access = await getPlatformAccess(session.user.id);
  if (!hasPlatformPermission(access.permissions, "platform.crm.manage")) {
    return new Response("Forbidden", { status: 403 });
  }

  const contacts = await db.crmContact.findMany({
    include: { tenant: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 10_000,
  });

  const header = [
    "Name",
    "Email",
    "Phone",
    "Company",
    "Job title",
    "Stage",
    "Source",
    "Tags",
    "Email consent",
    "SMS consent",
    "WhatsApp consent",
    "Unsubscribed",
    "Last contacted",
    "Created",
    "Workspace",
  ];

  const rows = contacts.map((contact) => [
    contact.name,
    contact.email ?? "",
    contact.phone ?? "",
    contact.company ?? "",
    contact.jobTitle ?? "",
    contact.stage,
    contact.source,
    parseTags(contact.tags).join("; "),
    contact.consentEmail ? "yes" : "no",
    contact.consentSms ? "yes" : "no",
    contact.consentWhatsapp ? "yes" : "no",
    formatDate(contact.unsubscribedAt, true),
    formatDate(contact.lastContactedAt, true),
    formatDate(contact.createdAt, true),
    contact.tenant?.name ?? "",
  ]);

  return new Response(toCsv([header, ...rows]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="crm-contacts-${new Date()
        .toISOString()
        .slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
