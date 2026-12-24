import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { readFile } from "node:fs/promises";
import { db } from "@/lib/db";
import { getSession, TENANT_COOKIE } from "@/lib/auth";
import { atLeast } from "@/lib/tenant";
import { audit } from "@/lib/audit";
import { assertOcrFile, extractOcr, OCR_MAX_BYTES, ocrExtensionOf } from "@/lib/ocr";
import { ocrToLessonBlocks, ocrToTextContent } from "@/lib/lesson-ocr";
import { createId, type LessonBlock } from "@/lib/lesson-blocks";
import { resolveStoragePath, saveUpload } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const jar = await cookies();
  const tenantId = jar.get(TENANT_COOKIE)?.value;
  if (!tenantId) return NextResponse.json({ error: "No active workspace" }, { status: 400 });

  const membership = await db.membership.findUnique({
    where: { tenantId_userId: { tenantId, userId: session.user.id } },
  });
  if (!membership || !atLeast(membership.role, "TEACHER")) {
    return NextResponse.json({ error: "Only teachers can import lesson content" }, { status: 403 });
  }

  const lesson = await db.lesson.findFirst({
    where: { id, course: { tenantId } },
    select: { id: true, courseId: true },
  });
  if (!lesson) return NextResponse.json({ error: "Lesson not found" }, { status: 404 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Invalid form data" }, { status: 400 });
  }

  const file = form.get("file");
  const attachmentId = String(form.get("attachmentId") ?? "").trim();
  const saveAttachment = String(form.get("saveAttachment") ?? "true") !== "false";
  const includeScanImages = String(form.get("includeScanImages") ?? "false") === "true";

  let buffer: Buffer;
  let name: string;
  let existingAttachment: { id: string; name: string } | null = null;

  if (file instanceof File && file.size > 0) {
    try {
      assertOcrFile({ name: file.name, size: file.size });
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Unsupported scan" },
        { status: 400 }
      );
    }
    buffer = Buffer.from(await file.arrayBuffer());
    name = file.name;
  } else if (attachmentId) {
    const attachment = await db.attachment.findFirst({
      where: { id: attachmentId, tenantId },
      select: { id: true, name: true, storageKey: true, size: true },
    });
    if (!attachment) {
      return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
    }
    try {
      assertOcrFile({ name: attachment.name, size: attachment.size });
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Unsupported attachment" },
        { status: 400 }
      );
    }
    buffer = await readFile(resolveStoragePath(attachment.storageKey)).catch(() => null) ?? Buffer.alloc(0);
    if (!buffer.byteLength || buffer.byteLength > OCR_MAX_BYTES) {
      return NextResponse.json({ error: "Attachment could not be read for OCR" }, { status: 400 });
    }
    name = attachment.name;
    existingAttachment = { id: attachment.id, name: attachment.name };
  } else {
    return NextResponse.json({ error: "Choose a scanned PDF or image" }, { status: 400 });
  }

  let savedAttachment: { id: string; url: string; name: string } | null = null;
  if (existingAttachment) {
    savedAttachment = {
      id: existingAttachment.id,
      url: `/api/files/${existingAttachment.id}`,
      name: existingAttachment.name,
    };
  } else if (saveAttachment) {
    const uploaded = new File([new Uint8Array(buffer)], name.slice(0, 200), {
      type: file instanceof File ? file.type : "",
    });
    const stored = await saveUpload(uploaded);
    const attachment = await db.attachment.create({
      data: {
        tenantId,
        courseId: lesson.courseId,
        lessonId: lesson.id,
        uploadedById: session.user.id,
        name: stored.name,
        mimeType: stored.mimeType,
        size: stored.size,
        storageKey: stored.storageKey,
        kind: stored.kind,
      },
    });
    await audit({
      tenantId,
      actorId: session.user.id,
      action: "file.uploaded",
      target: attachment.id,
      meta: { name: attachment.name, size: attachment.size, source: "ocr-import" },
    });
    savedAttachment = {
      id: attachment.id,
      url: `/api/files/${attachment.id}`,
      name: attachment.name,
    };
  }

  try {
    const result = await extractOcr({ buffer, name });
    const blocks: LessonBlock[] = ocrToLessonBlocks(result.text);
    const equations = ocrToTextContent(result.text, { equationsAsBlocks: true }).equations;
    if (
      includeScanImages &&
      savedAttachment &&
      ocrExtensionOf(savedAttachment.name) !== "pdf" &&
      savedAttachment.url
    ) {
      blocks.push({
        id: createId(),
        type: "image",
        title: "Scanned page",
        columns: 1,
        images: [
          {
            id: createId("i"),
            url: savedAttachment.url,
            caption: savedAttachment.name,
          },
        ],
      });
    }

    await audit({
      tenantId,
      actorId: session.user.id,
      action: "lesson.ocr_imported",
      target: lesson.id,
      meta: {
        name,
        pages: result.pageCount,
        characters: result.text.length,
        blocks: blocks.length,
        attachmentId: savedAttachment?.id ?? null,
      },
    });

    return NextResponse.json({
      text: result.text,
      pages: result.pages,
      pageCount: result.pageCount,
      blocks,
      equations,
      attachment: savedAttachment,
      warnings: result.warnings,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "OCR failed";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
