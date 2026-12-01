import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { recordCrmActivity } from "@/lib/crm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type UnsubscribeContext = { params: Promise<{ token: string }> };

function back(request: Request, token: string, key: "done" | "error", message?: string) {
  const url = new URL(`/unsubscribe/${encodeURIComponent(token)}`, request.url);
  url.searchParams.set(key, message ?? "1");
  return NextResponse.redirect(url, { status: 303 });
}

/** POST-only so mail scanners cannot unsubscribe someone by opening a link. */
export async function POST(request: Request, { params }: UnsubscribeContext) {
  const { token } = await params;

  try {
    const recipient = await db.crmCampaignRecipient.findUnique({
      where: { trackingToken: token },
      select: {
        id: true,
        campaignId: true,
        contactId: true,
        unsubscribedAt: true,
        campaign: { select: { name: true } },
      },
    });
    if (!recipient) return back(request, token, "error", "Unknown unsubscribe link");

    const firstUnsubscribe = !recipient.unsubscribedAt;
    const now = new Date();

    await db.$transaction([
      db.crmCampaignRecipient.update({
        where: { id: recipient.id },
        data: { unsubscribedAt: recipient.unsubscribedAt ?? now },
      }),
      ...(firstUnsubscribe
        ? [
            db.crmCampaign.update({
              where: { id: recipient.campaignId },
              data: { unsubscribedCount: { increment: 1 } },
            }),
          ]
        : []),
      ...(recipient.contactId
        ? [
            db.crmContact.update({
              where: { id: recipient.contactId },
              data: {
                unsubscribedAt: now,
                consentEmail: false,
                consentSms: false,
                consentWhatsapp: false,
              },
            }),
          ]
        : []),
    ]);

    if (recipient.contactId) {
      await recordCrmActivity({
        contactId: recipient.contactId,
        type: "UNSUBSCRIBE",
        summary: `Unsubscribed from “${recipient.campaign.name}”`,
        campaignId: recipient.campaignId,
      });
    }

    return back(request, token, "done");
  } catch (error) {
    console.error("[crm] unsubscribe failed", error);
    return back(request, token, "error", "We could not unsubscribe you. Please try again.");
  }
}
