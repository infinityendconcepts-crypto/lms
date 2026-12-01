import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type TrackContext = { params: Promise<{ token: string }> };

function safeTarget(raw: string | null) {
  if (!raw) return null;
  try {
    const target = new URL(raw);
    if (target.protocol !== "http:" && target.protocol !== "https:") return null;
    return target.toString();
  } catch {
    return null;
  }
}

/**
 * Redirects a tracked link after recording the click. The target must be a
 * link that actually appears in the campaign body, which prevents this route
 * from being used as a general-purpose open redirect.
 */
export async function GET(request: Request, { params }: TrackContext) {
  const { token } = await params;
  const target = safeTarget(new URL(request.url).searchParams.get("url"));
  if (!target) return new NextResponse("Invalid link", { status: 400 });

  try {
    const recipient = await db.crmCampaignRecipient.findUnique({
      where: { trackingToken: token },
      select: {
        id: true,
        campaignId: true,
        clickedAt: true,
        campaign: { select: { body: true } },
      },
    });

    if (!recipient || !recipient.campaign.body.includes(target)) {
      return new NextResponse("Link not found", { status: 404 });
    }

    await db.$transaction([
      db.crmCampaignRecipient.update({
        where: { id: recipient.id },
        data: {
          clickedAt: recipient.clickedAt ?? new Date(),
          clickCount: { increment: 1 },
        },
      }),
      ...(recipient.clickedAt
        ? []
        : [
            db.crmCampaign.update({
              where: { id: recipient.campaignId },
              data: { clickedCount: { increment: 1 } },
            }),
          ]),
    ]);

    return NextResponse.redirect(target, { status: 302 });
  } catch (error) {
    console.error("[crm] click tracking failed", error);
    return new NextResponse("Link could not be opened", { status: 500 });
  }
}
