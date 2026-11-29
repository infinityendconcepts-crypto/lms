import "server-only";

import type { MeetingIntegration } from "@prisma/client";
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/ai/crypto";

export type MeetingProvider = "ZOOM" | "TEAMS";

export const MEETING_PROVIDERS: { id: MeetingProvider; label: string; short: string }[] = [
  { id: "ZOOM", label: "Zoom", short: "Zoom" },
  { id: "TEAMS", label: "Microsoft Teams", short: "Teams" },
];

export class MeetingProviderError extends Error {}

export type MeetingConfig = {
  provider: MeetingProvider;
  accountId: string;
  clientId: string;
  clientSecret: string;
  userId: string;
};

export type CreateMeetingInput = {
  title: string;
  startsAt: Date;
  durationMin: number;
  agenda?: string;
};

export type CreatedMeeting = {
  joinUrl: string;
  hostUrl: string | null;
  externalId: string;
};

export function isMeetingProvider(value: string): value is MeetingProvider {
  return value === "ZOOM" || value === "TEAMS";
}

export function meetingProviderLabel(provider: string) {
  return MEETING_PROVIDERS.find((p) => p.id === provider)?.label ?? provider;
}

export async function getMeetingIntegration(tenantId: string, provider: MeetingProvider) {
  return db.meetingIntegration.findUnique({
    where: { tenantId_provider: { tenantId, provider } },
  });
}

/** Resolve and decrypt a workspace connection only when an API call needs it. */
export async function getMeetingConfig(
  tenantId: string,
  provider: MeetingProvider
): Promise<MeetingConfig> {
  const row = await getMeetingIntegration(tenantId, provider);
  if (!row?.enabled) {
    throw new MeetingProviderError(
      `${meetingProviderLabel(provider)} is not enabled for this workspace. Add its details in Settings → Meetings.`
    );
  }
  if (!row.accountId || !row.clientId || !row.clientSecretEnc) {
    throw new MeetingProviderError(
      `${meetingProviderLabel(provider)} credentials are incomplete. Re-enter them in Settings → Meetings.`
    );
  }
  if (provider === "TEAMS" && !row.userId) {
    throw new MeetingProviderError(
      "Microsoft Teams needs the meeting organiser's user object ID or UPN in Settings → Meetings."
    );
  }

  let clientSecret: string | null;
  try {
    clientSecret = decryptSecret(row.clientSecretEnc);
  } catch {
    throw new MeetingProviderError(
      "The stored meeting API secret could not be decrypted. Re-enter it in Settings → Meetings."
    );
  }
  if (!clientSecret) {
    throw new MeetingProviderError("Re-enter the meeting API secret in Settings → Meetings.");
  }

  return {
    provider,
    accountId: row.accountId,
    clientId: row.clientId,
    clientSecret,
    userId: row.userId?.trim() || (provider === "ZOOM" ? "me" : ""),
  };
}

function errorDetail(status: number, payload: unknown) {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    const nested = record.error && typeof record.error === "object"
      ? (record.error as Record<string, unknown>)
      : null;
    const detail =
      nested?.message ?? record.message ?? record.error_description ?? record.error ?? record.reason;
    if (typeof detail === "string" && detail.trim()) {
      return detail.trim().slice(0, 300);
    }
  }
  return `HTTP ${status}`;
}

async function readResponse(response: Response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

async function requestJson<T extends Record<string, unknown>>(
  url: string,
  init: RequestInit,
  context: string
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new MeetingProviderError(`${context}: the provider could not be reached.`);
  }

  const payload = await readResponse(response);
  if (!response.ok) {
    throw new MeetingProviderError(`${context}: ${errorDetail(response.status, payload)}`);
  }
  if (!payload || typeof payload !== "object") {
    throw new MeetingProviderError(`${context}: unexpected provider response.`);
  }
  return payload as T;
}

async function requestNoContent(url: string, init: RequestInit, context: string) {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new MeetingProviderError(`${context}: the provider could not be reached.`);
  }
  if (!response.ok) {
    throw new MeetingProviderError(
      `${context}: ${errorDetail(response.status, await readResponse(response))}`
    );
  }
}

async function zoomAccessToken(config: MeetingConfig) {
  const query = new URLSearchParams({
    grant_type: "account_credentials",
    account_id: config.accountId,
  });
  const basic = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");
  const data = await requestJson<{ access_token?: string }>(
    `https://zoom.us/oauth/token?${query.toString()}`,
    { method: "POST", headers: { Authorization: `Basic ${basic}` } },
    "Zoom authentication failed"
  );
  if (!data.access_token) {
    throw new MeetingProviderError("Zoom authentication failed: no access token returned.");
  }
  return data.access_token;
}

async function graphAccessToken(config: MeetingConfig) {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    scope: "https://graph.microsoft.com/.default",
    grant_type: "client_credentials",
  });
  const data = await requestJson<{ access_token?: string }>(
    `https://login.microsoftonline.com/${encodeURIComponent(config.accountId)}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    },
    "Microsoft authentication failed"
  );
  if (!data.access_token) {
    throw new MeetingProviderError("Microsoft authentication failed: no access token returned.");
  }
  return data.access_token;
}

async function createZoomMeeting(config: MeetingConfig, input: CreateMeetingInput): Promise<CreatedMeeting> {
  const token = await zoomAccessToken(config);
  const data = await requestJson<{
    id?: number | string;
    join_url?: string;
    start_url?: string;
  }>(
    `https://api.zoom.us/v2/users/${encodeURIComponent(config.userId)}/meetings`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        topic: input.title,
        type: 2,
        start_time: input.startsAt.toISOString(),
        duration: input.durationMin,
        timezone: "UTC",
        agenda: input.agenda ?? "",
        settings: {
          host_video: true,
          participant_video: true,
          waiting_room: false,
        },
      }),
    },
    "Zoom could not create the meeting"
  );

  if (!data.join_url || data.id === undefined || data.id === null) {
    throw new MeetingProviderError("Zoom created the meeting but returned no join link.");
  }
  return {
    joinUrl: data.join_url,
    hostUrl: data.start_url ?? null,
    externalId: String(data.id),
  };
}

async function createTeamsMeeting(config: MeetingConfig, input: CreateMeetingInput): Promise<CreatedMeeting> {
  const token = await graphAccessToken(config);
  const end = new Date(input.startsAt.getTime() + input.durationMin * 60_000);
  const data = await requestJson<{ id?: string; joinWebUrl?: string }>(
    `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(config.userId)}/onlineMeetings`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        subject: input.title,
        startDateTime: input.startsAt.toISOString(),
        endDateTime: end.toISOString(),
        joinMeetingIdSettings: { isPasscodeRequired: false },
      }),
    },
    "Microsoft Teams could not create the meeting"
  );

  if (!data.joinWebUrl || !data.id) {
    throw new MeetingProviderError("Teams created the meeting but returned no join link.");
  }
  return { joinUrl: data.joinWebUrl, hostUrl: null, externalId: data.id };
}

export async function createMeeting(
  provider: MeetingProvider,
  config: MeetingConfig,
  input: CreateMeetingInput
) {
  return provider === "ZOOM"
    ? createZoomMeeting(config, input)
    : createTeamsMeeting(config, input);
}

export async function testMeetingConfig(config: MeetingConfig) {
  if (config.provider === "ZOOM") {
    await zoomAccessToken(config);
  } else {
    await graphAccessToken(config);
  }
}

export async function cancelMeeting(
  provider: MeetingProvider,
  config: MeetingConfig,
  externalId: string
) {
  if (provider === "ZOOM") {
    const token = await zoomAccessToken(config);
    await requestNoContent(
      `https://api.zoom.us/v2/meetings/${encodeURIComponent(externalId)}`,
      { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
      "Zoom could not cancel the meeting"
    );
    return;
  }

  const token = await graphAccessToken(config);
  await requestNoContent(
    `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(config.userId)}/onlineMeetings/${encodeURIComponent(externalId)}`,
    { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
    "Microsoft Teams could not cancel the meeting"
  );
}

export function toMeetingIntegrationRow(row: MeetingIntegration) {
  return {
    id: row.id,
    provider: row.provider,
    enabled: row.enabled,
    accountId: row.accountId,
    clientId: row.clientId,
    clientSecretHint: row.clientSecretHint,
    userId: row.userId,
    lastCheckedAt: row.lastCheckedAt,
    lastError: row.lastError,
  };
}
