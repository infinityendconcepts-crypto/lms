import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type TrackContext = { params: Promise<{ token: string }> };

// 1x1 transparent GIF. Tracking must never break the email, so unknown tokens
// and write failures still return the pixel.
const PIXEL = new Uint8Array(
  Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64")
);

function pixel() {
  return new NextResponse(PIXEL, {
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      Pragma: "no-cache",
      Expires: "0",
    },
  });
}

export async function GET(_request: Request, { params }: TrackContext) {
  try {
    const { token } = await params;
    const recipient = await db.crmCampaignRecipient.findUnique({
      where: { trackingToken: token },
      select: { id: true, campaignId: true, openedAt: true },
    });

    if (recipient) {
      await db.$transaction([
        db.crmCampaignRecipient.update({
          where: { id: recipient.id },
          data: {
            openedAt: recipient.openedAt ?? new Date(),
            openCount: { increment: 1 },
          },
        }),
        ...(recipient.openedAt
          ? []
          : [
              db.crmCampaign.update({
                where: { id: recipient.campaignId },
                data: { openedCount: { increment: 1 } },
              }),
            ]),
      ]);
    }
  } catch (error) {
    console.error("[crm] open tracking failed", error);
  }

  return pixel();
}
