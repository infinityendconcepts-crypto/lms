import { Badge, PageHeader, Tabs } from "@/components/ui";
import { ActionNotice } from "@/components/admin/ActionNotice";
import { ContactsPanel } from "@/components/admin/crm/ContactsPanel";
import { CampaignsPanel } from "@/components/admin/crm/CampaignsPanel";
import { TemplatesPanel } from "@/components/admin/crm/TemplatesPanel";
import { SegmentsPanel } from "@/components/admin/crm/SegmentsPanel";
import { db } from "@/lib/db";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { isSmsConfigured, isWhatsAppConfigured } from "@/lib/messaging-config";
import { contactWhereForFilters, parseSegmentFilters, parseTags } from "@/lib/crm";

export const metadata = { title: "CRM & marketing · Platform admin" };
export const dynamic = "force-dynamic";

const TABS = ["contacts", "campaigns", "templates", "segments"] as const;
type Tab = (typeof TABS)[number];

const CRM_STAGES = ["LEAD", "QUALIFIED", "CUSTOMER", "PARTNER", "CHURNED"] as const;

function tabHref(tab: Tab) {
  return `/admin/crm?tab=${tab}`;
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    saved?: string;
    error?: string;
    tab?: string;
    q?: string;
    stage?: string;
  }>;
}) {
  const sp = await searchParams;
  await requirePlatformAdmin("platform.crm.manage");
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "contacts";
  const q = (sp.q ?? "").trim().slice(0, 120);
  const stage = CRM_STAGES.includes(sp.stage as (typeof CRM_STAGES)[number])
    ? (sp.stage ?? null)
    : null;

  const [
    contacts,
    campaigns,
    templates,
    segments,
    tenants,
    totalContacts,
    leadCount,
    customerCount,
    campaignCount,
    tagRows,
    smsReady,
    whatsappReady,
  ] = await Promise.all([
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
        segment: { select: { id: true, name: true } },
        template: { select: { id: true, name: true } },
        _count: { select: { recipients: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.crmTemplate.findMany({
      include: { _count: { select: { campaigns: true } } },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
    db.crmSegment.findMany({
      include: { _count: { select: { campaigns: true } } },
      orderBy: { updatedAt: "desc" },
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
    db.crmCampaign.count(),
    db.crmContact.findMany({ select: { tags: true }, take: 2_000 }),
    isSmsConfigured(),
    isWhatsAppConfigured(),
  ]);

  const audienceCounts: Record<string, number> = {};
  await Promise.all(
    segments.map(async (segment) => {
      audienceCounts[segment.id] = await db.crmContact.count({
        where: contactWhereForFilters(parseSegmentFilters(segment.filters), {
          marketingOnly: true,
        }),
      });
    })
  );

  const tags = Array.from(new Set(tagRows.flatMap((row) => parseTags(row.tags)))).sort();
  const sentCount = campaigns.filter((campaign) => campaign.status === "SENT").length;
  const scheduledCount = campaigns.filter((campaign) => campaign.status === "SCHEDULED").length;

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
            { href: tabHref("campaigns"), label: "Campaigns", count: campaignCount },
            { href: tabHref("templates"), label: "Templates", count: templates.length },
            { href: tabHref("segments"), label: "Segments", count: segments.length },
          ]}
          current={tabHref(tab)}
        />
      </div>

      {tab === "contacts" && (
        <ContactsPanel
          contacts={contacts}
          totalContacts={totalContacts}
          leadCount={leadCount}
          customerCount={customerCount}
          campaignCount={campaignCount}
          q={q}
          stage={stage}
        />
      )}

      {tab === "campaigns" && (
        <CampaignsPanel
          campaigns={campaigns}
          segments={segments.map((segment) => ({ id: segment.id, name: segment.name }))}
          tenants={tenants}
          tags={tags}
          templates={templates.map((t) => ({ id: t.id, name: t.name, channel: t.channel, subject: t.subject, body: t.body }))}
          smsReady={smsReady}
          whatsappReady={whatsappReady}
          sentCount={sentCount}
          scheduledCount={scheduledCount}
        />
      )}

      {tab === "templates" && <TemplatesPanel templates={templates} />}

      {tab === "segments" && (
        <SegmentsPanel segments={segments} tenants={tenants} audienceCounts={audienceCounts} />
      )}
    </div>
  );
}
