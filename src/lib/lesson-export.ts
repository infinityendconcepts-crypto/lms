/**
 * Portable lesson export format.
 *
 * The exported JSON is meant for moving a lesson into another LMS that
 * supports the same six block types: text, video, code, math, image gallery
 * and presentation. It deliberately includes the referenced code pads and
 * file metadata, because Nkanyezi stores those separately from the blocks.
 */
import { parseLessonBlocks, type LessonBlock } from "@/lib/lesson-blocks";

export const LESSON_EXPORT_FORMAT = "nkanyezi.lesson.v1";

export type ExportableCodePad = {
  id: string;
  title: string;
  language: string;
  prompt: string;
  starterCode: string;
  solution: string | null;
  published: boolean;
};

export type ExportableAttachment = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: string;
};

export type LessonExportInput = {
  lesson: {
    id: string;
    title: string;
    summary: string | null;
    content: string;
    contentBlocks: string;
    estimatedMinutes: number;
    published: boolean;
    order: number;
    opensAt: Date | null;
    closesAt: Date | null;
    prerequisiteIds: string;
    meetingUrl: string | null;
    codePadId: string | null;
  };
  courseTitle: string;
  tenantName: string;
  stageTitle?: string | null;
  prerequisites: { id: string; title: string }[];
  codePads: ExportableCodePad[];
  attachments: ExportableAttachment[];
};

type LegacyFields = {
  content: string;
  meetingUrl: string | null;
  codePadId: string | null;
  videoAttachments: { id: string; name: string }[];
};

function portableBlock(
  block: LessonBlock,
  pads: Map<string, ExportableCodePad>,
  files: Map<string, ExportableAttachment>
) {
  const fileFor = (id: string) => {
    const file = files.get(id);
    if (!file) return null;
    return { ...file, url: `/api/files/${file.id}` };
  };

  switch (block.type) {
    case "text":
      return { id: block.id, type: "text", content: block.content };
    case "video":
      return {
        id: block.id,
        type: "video",
        title: block.title,
        source: block.source,
        url: block.url,
        attachmentId: block.attachmentId || null,
        file: block.attachmentId ? fileFor(block.attachmentId) : null,
      };
    case "code": {
      const pad = pads.get(block.padId) ?? null;
      return {
        id: block.id,
        type: "code",
        title: block.title,
        padId: block.padId || null,
        code: pad
          ? {
              id: pad.id,
              title: pad.title,
              language: pad.language,
              prompt: pad.prompt,
              starterCode: pad.starterCode,
              solution: pad.solution,
              published: pad.published,
            }
          : null,
      };
    }
    case "math":
      return { id: block.id, type: "math", title: block.title, content: block.content };
    case "image":
      return {
        id: block.id,
        type: "image",
        title: block.title,
        columns: block.columns,
        images: block.images.map((image) => ({
          ...image,
          file: image.url.startsWith("/api/files/")
            ? fileFor(image.url.split("/")[3]?.split("?")[0] ?? "")
            : null,
        })),
      };
    case "presentation":
      return {
        id: block.id,
        type: "presentation",
        title: block.title,
        slides: block.slides.map((slide) => ({
          ...slide,
          file: slide.imageUrl.startsWith("/api/files/")
            ? fileFor(slide.imageUrl.split("/")[3]?.split("?")[0] ?? "")
            : null,
        })),
      };
  }
}

/** Build a portable, JSON-serializable lesson payload. */
export function buildLessonExport(input: LessonExportInput, exportedAt = new Date()) {
  const legacy: LegacyFields = {
    content: input.lesson.content,
    meetingUrl: input.lesson.meetingUrl,
    codePadId: input.lesson.codePadId,
    videoAttachments: input.attachments
      .filter((file) => file.kind === "video")
      .map((file) => ({ id: file.id, name: file.name })),
  };
  const blocks = parseLessonBlocks(input.lesson.contentBlocks, legacy);
  const pads = new Map(input.codePads.map((pad) => [pad.id, pad]));
  const files = new Map(input.attachments.map((file) => [file.id, file]));
  const usedPadIds = new Set(
    blocks.flatMap((block) => (block.type === "code" && block.padId ? [block.padId] : []))
  );

  return {
    format: LESSON_EXPORT_FORMAT,
    version: 1,
    exportedAt: exportedAt.toISOString(),
    source: {
      product: "Nkanyezi LMS",
      tenantName: input.tenantName,
      courseTitle: input.courseTitle,
      lessonId: input.lesson.id,
    },
    lesson: {
      title: input.lesson.title,
      summary: input.lesson.summary,
      markdown: input.lesson.content,
      estimatedMinutes: input.lesson.estimatedMinutes,
      published: input.lesson.published,
      order: input.lesson.order,
      opensAt: input.lesson.opensAt?.toISOString() ?? null,
      closesAt: input.lesson.closesAt?.toISOString() ?? null,
      stageTitle: input.stageTitle ?? null,
      prerequisites: input.prerequisites,
      blocks: blocks.map((block) => portableBlock(block, pads, files)),
    },
    codePads: input.codePads.filter((pad) => usedPadIds.has(pad.id)),
    files: input.attachments.map((file) => ({
      ...file,
      url: `/api/files/${file.id}`,
    })),
  };
}
