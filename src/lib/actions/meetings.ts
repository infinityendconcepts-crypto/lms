"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant";
import { audit } from "@/lib/audit";
import { encryptSecret, secretHint } from "@/lib/ai/crypto";
import {
  cancelMeeting,
  createMeeting,
  getMeetingConfig,
  getMeetingIntegration,
  isMeetingProvider,
  meetingProviderLabel,
  testMeetingConfig,
  type MeetingProvider,
} from "@/lib/meeting-integrations";

function text(formData: FormData, key: string, max = 500) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function encode(value: string) {
  return encodeURIComponent(value.slice(0, 500));
}

function failSettings(message: string): never {
  redirect(`/dashboard/settings?tab=meetings&error=${encode(message)}`);
}

function failMeetings(message: string): never {
  redirect(`/dashboard/meetings?error=${encode(message)}`);
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function safeUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function parseStart(value: string) {
  if (!value) return null;
  const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
    ? `${value}:00Z`
    : value;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return null;
  if (date.getTime() < Date.now() - 60_000) return null;
  return date;
}

function revalidateMeetingPages() {
  revalidatePath("/dashboard/meetings");
  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard", "layout");
}

export async function saveMeetingIntegrationAction(formData: FormData) {
  const ctx = await requireTenant("ADMIN");
  const providerRaw = text(formData, "provider", 20);
  if (!isMeetingProvider(providerRaw)) failSettings("Choose a valid meeting provider.");
  const provider = providerRaw;

  const enabled = formData.get("enabled") === "on";
  const clearSecret = formData.get("clearSecret") === "on";
  const accountId = text(formData, "accountId", 200);
  const clientId = text(formData, "clientId", 200);
  const userId = text(formData, "userId", 320);
  const secret = text(formData, "clientSecret", 500);

  const existing = await getMeetingIntegration(ctx.tenant.id, provider);
  const secretEnc = clearSecret
    ? null
    : secret
      ? encryptSecret(secret)
      : (existing?.clientSecretEnc ?? null);
  const secretHintValue = clearSecret
    ? null
    : secret
      ? secretHint(secret)
      : (existing?.clientSecretHint ?? null);

  if (enabled) {
    if (!accountId || !clientId || !secretEnc) {
      failSettings(`Enter the account ID, client ID and secret for ${meetingProviderLabel(provider)}.`);
    }
    if (provider === "TEAMS" && !userId) {
      failSettings("Enter the Microsoft user object ID or UPN for the meeting organiser.");
    }
  }

  await db.meetingIntegration.upsert({
    where: { tenantId_provider: { tenantId: ctx.tenant.id, provider } },
    create: {
      tenantId: ctx.tenant.id,
      provider,
      enabled,
      accountId: accountId || null,
      clientId: clientId || null,
      clientSecretEnc: secretEnc,
      clientSecretHint: secretHintValue,
      userId: userId || null,
      lastError: null,
    },
    update: {
      enabled,
      accountId: accountId || null,
      clientId: clientId || null,
      clientSecretEnc: secretEnc,
      clientSecretHint: secretHintValue,
      userId: userId || null,
      lastError: null,
    },
  });

  await audit({
    tenantId: ctx.tenant.id,
    actorId: ctx.user.id,
    action: "meeting.integration_saved",
    target: provider,
    meta: { provider, enabled, hasSecret: Boolean(secretEnc) },
  });

  revalidateMeetingPages();
  redirect("/dashboard/settings?tab=meetings&saved=1");
}

export async function testMeetingIntegrationAction(formData: FormData) {
  const ctx = await requireTenant("ADMIN");
  const providerRaw = text(formData, "provider", 20);
  if (!isMeetingProvider(providerRaw)) failSettings("Choose a valid meeting provider.");
  const provider = providerRaw;

  const row = await getMeetingIntegration(ctx.tenant.id, provider);
  if (!row) failSettings(`Save ${meetingProviderLabel(provider)} settings before testing.`);

  let failure: string | null = null;
  try {
    const config = await getMeetingConfig(ctx.tenant.id, provider);
    await testMeetingConfig(config);
  } catch (error) {
    failure = errorMessage(error, "Connection test failed.");
  }

  await db.meetingIntegration.update({
    where: { id: row.id },
    data: { lastCheckedAt: new Date(), lastError: failure ? failure.slice(0, 400) : null },
  });
  await audit({
    tenantId: ctx.tenant.id,
    actorId: ctx.user.id,
    action: "meeting.integration_tested",
    target: provider,
    meta: failure ? { ok: false, error: failure.slice(0, 200) } : { ok: true },
  });

  revalidateMeetingPages();
  if (failure) failSettings(failure);
  redirect(
    `/dashboard/settings?tab=meetings&tested=${encode(`${meetingProviderLabel(provider)} connection verified`)}`
  );
}

export async function createWorkspaceMeetingAction(formData: FormData) {
  const ctx = await requireTenant("TEACHER");
  const providerRaw = text(formData, "provider", 20);
  if (!isMeetingProvider(providerRaw)) failMeetings("Choose a valid meeting provider.");
  const provider = providerRaw;

  const title = text(formData, "title", 120);
  if (title.length < 2) failMeetings("Enter a meeting title.");

  const startsAt = parseStart(text(formData, "startsAt", 60));
  if (!startsAt) failMeetings("Choose a current or future start time in UTC.");

  const durationMin = Number(text(formData, "durationMin", 10));
  if (!Number.isInteger(durationMin) || durationMin < 15 || durationMin > 480) {
    failMeetings("Duration must be between 15 minutes and 8 hours.");
  }

  const lessonId = text(formData, "lessonId", 100) || null;
  const lesson = lessonId
    ? await db.lesson.findFirst({
        where: { id: lessonId, course: { tenantId: ctx.tenant.id } },
        select: { id: true, courseId: true, title: true },
      })
    : null;
  if (lessonId && !lesson) failMeetings("That lesson was not found in this workspace.");

  let config;
  try {
    config = await getMeetingConfig(ctx.tenant.id, provider);
  } catch (error) {
    failMeetings(errorMessage(error, `${meetingProviderLabel(provider)} is not configured.`));
  }

  let created;
  try {
    created = await createMeeting(provider, config, {
      title,
      startsAt,
      durationMin,
      agenda: lesson ? `Lesson: ${lesson.title}` : undefined,
    });
  } catch (error) {
    failMeetings(errorMessage(error, `${meetingProviderLabel(provider)} could not create the meeting.`));
  }

  const joinUrl = safeUrl(created.joinUrl);
  const hostUrl = created.hostUrl ? safeUrl(created.hostUrl) : null;
  if (!joinUrl) failMeetings("The provider returned an invalid meeting link.");

  const meeting = await db.$transaction(async (tx) => {
    const row = await tx.workspaceMeeting.create({
      data: {
        tenantId: ctx.tenant.id,
        provider,
        title,
        startsAt,
        durationMin,
        joinUrl,
        hostUrl,
        externalId: created.externalId,
        lessonId: lesson?.id ?? null,
        courseId: lesson?.courseId ?? null,
        createdById: ctx.user.id,
      },
    });
    if (lesson) {
      await tx.lesson.update({
        where: { id: lesson.id },
        data: { meetingUrl: joinUrl },
      });
    }
    return row;
  });

  await audit({
    tenantId: ctx.tenant.id,
    actorId: ctx.user.id,
    action: "meeting.created",
    target: meeting.id,
    meta: { provider, hasLesson: Boolean(lesson), title },
  });

  revalidateMeetingPages();
  redirect("/dashboard/meetings?created=1");
}

export async function removeWorkspaceMeetingAction(formData: FormData) {
  const ctx = await requireTenant("TEACHER");
  const id = text(formData, "meetingId", 100);
  const meeting = await db.workspaceMeeting.findFirst({
    where: { id, tenantId: ctx.tenant.id },
  });
  if (!meeting) failMeetings("Meeting not found.");

  let remoteCancelled = false;
  let remoteError: string | null = null;
  if (meeting.externalId && meeting.status === "ACTIVE") {
    try {
      const config = await getMeetingConfig(ctx.tenant.id, meeting.provider as MeetingProvider);
      await cancelMeeting(config.provider, config, meeting.externalId);
      remoteCancelled = true;
    } catch (error) {
      remoteError = errorMessage(error, "Provider cancellation failed.").slice(0, 200);
    }
  }

  await db.$transaction(async (tx) => {
    if (meeting.lessonId) {
      const linked = await tx.lesson.findFirst({
        where: { id: meeting.lessonId, meetingUrl: meeting.joinUrl },
        select: { id: true },
      });
      if (linked) {
        await tx.lesson.update({ where: { id: linked.id }, data: { meetingUrl: null } });
      }
    }
    await tx.workspaceMeeting.delete({ where: { id: meeting.id } });
  });

  await audit({
    tenantId: ctx.tenant.id,
    actorId: ctx.user.id,
    action: "meeting.removed",
    target: meeting.id,
    meta: { provider: meeting.provider, remoteCancelled, remoteError },
  });

  revalidateMeetingPages();
  const warning = remoteError ? `&warn=${encode(`Local meeting removed. Provider: ${remoteError}`)}` : "";
  redirect(`/dashboard/meetings?removed=1${warning}`);
}
