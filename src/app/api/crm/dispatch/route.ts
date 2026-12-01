import { NextResponse } from "next/server";
import { dispatchDueCampaigns } from "@/lib/crm-dispatch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function clamp(raw: string | null, fallback: number, max: number) {
  if (!raw) return fallback;
  const value = Math.floor(Number(raw));
  if (!Number.isFinite(value)) return fallback;
  return Math.min(Math.max(value, 1), max);
}

/**
 * Cron entry point for scheduled and in-progress campaigns. Protect it with
 * `CRM_CRON_SECRET` (Authorization: Bearer <secret> or ?secret=<secret>).
 */
async function run(request: Request) {
  const secret = process.env.CRM_CRON_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { error: "CRM_CRON_SECRET is not configured" },
      { status: 503 }
    );
  }

  const url = new URL(request.url);
  const authorization = request.headers.get("authorization") ?? "";
  const bearer = authorization.replace(/^Bearer\s+/i, "").trim();
  const provided = bearer || url.searchParams.get("secret") || "";
  if (provided !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await dispatchDueCampaigns({
    campaignLimit: clamp(url.searchParams.get("campaignLimit"), 3, 10),
    batchSize: clamp(url.searchParams.get("batchSize"), 25, 100),
  });

  return NextResponse.json({ ok: true, ...result });
}

export async function GET(request: Request) {
  return run(request);
}

export async function POST(request: Request) {
  return run(request);
}
