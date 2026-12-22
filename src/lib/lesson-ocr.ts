/**
 * Map OCR-extracted text into editable lesson blocks.
 * Client-safe so the import preview can regenerate blocks after the teacher edits the text.
 */
import { createId, type LessonBlock } from "@/lib/lesson-blocks";

const MAX_BLOCKS = 40;
const MAX_PARAGRAPH_CHARS = 1800;

function normalize(raw: string) {
  return raw
    .replace(/\r\n?/g, "\n")
    // Page labels added by the OCR service are separators, not lesson headings.
    .replace(/^\s*#{1,3}\s*Page\s+\d+\s*$/gim, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isHeadingLine(line: string) {
  const value = line.trim();
  if (!value || value.length > 95) return false;
  if (/^#{1,6}\s+\S/.test(value)) return true;
  if (/^(chapter|section|unit|lesson|part|activity|example|exercise|summary|introduction)\b/i.test(value)) {
    return true;
  }
  if (/^(\d{1,2}(\.\d+)*|[IVXLC]+)[.)]\s+[A-Z]/.test(value) && value.length <= 70) return true;
  if (/^[A-Z0-9][A-Z0-9 ,:&/()'-]{3,60}$/.test(value) && !/[.!?]$/.test(value)) return true;
  return false;
}

function looksLikeMath(chunk: string) {
  const value = chunk.trim();
  if (!value || value.length > 500) return false;
  if (/\$\$[\s\S]+\$\$/.test(value)) return true;
  if (/\\(frac|sqrt|int|sum|prod|lim|times|divide|cdot|alpha|beta|theta|pi|leq|geq|neq)/.test(value)) {
    return true;
  }
  if (!/[=≈≠≤≥+\-*/^²³√]/.test(value)) return false;
  const words = value.match(/[A-Za-z]{3,}/g) ?? [];
  const symbols = value.match(/[=≈≠≤≥+\-*/^²³√()[\]{}0-9]/g) ?? [];
  // Short equation with very little prose, or a line made mostly of symbols,
  // but never a divider line or a line without any letters/numbers.
  if (!/[A-Za-z0-9]/.test(value)) return false;
  return symbols.length >= 2 && (words.length <= 2 || symbols.length > words.length * 2);
}

function formatHeading(line: string) {
  return /^#{1,6}\s+/.test(line) ? line : `## ${line}`;
}

function splitParagraph(paragraph: string) {
  const lines = paragraph.split("\n");
  const pieces: string[] = [];
  let buffer: string[] = [];
  let size = 0;

  function flush() {
    const text = buffer.join("\n").trim();
    if (text) pieces.push(text);
    buffer = [];
    size = 0;
  }

  for (const line of lines) {
    const lineSize = line.length + 1;
    const listItem = /^\s*([-*•]|\d{1,2}[.)])\s+\S/.test(line);
    if (buffer.length && (size + lineSize > MAX_PARAGRAPH_CHARS || (!listItem && isHeadingLine(line)))) {
      flush();
    }
    buffer.push(line);
    size += lineSize;
  }
  flush();
  return pieces;
}

export function ocrToLessonBlocks(raw: string): LessonBlock[] {
  const text = normalize(raw);
  if (!text) return [];

  const blocks: LessonBlock[] = [];
  for (const paragraph of text.split(/\n\s*\n/)) {
    for (const piece of splitParagraph(paragraph)) {
      if (blocks.length >= MAX_BLOCKS) return blocks;

      if (looksLikeMath(piece)) {
        const content = piece.replace(/^\$\$|\$\$$/g, "").trim();
        blocks.push({ id: createId(), type: "math", title: "Mathematics", content });
        continue;
      }

      const lines = piece.split("\n").map((line) => line.trimEnd());
      const listLines = lines.filter((line) => /^\s*([-*•]|\d{1,2}[.)])\s+\S/.test(line)).length;
      if (lines.length >= 2 && listLines >= lines.length / 2) {
        blocks.push({ id: createId(), type: "text", content: piece });
        continue;
      }
      const first = lines[0]?.trim() ?? "";
      if (lines.length > 1 && isHeadingLine(first)) {
        blocks.push({
          id: createId(),
          type: "text",
          content: [formatHeading(first), lines.slice(1).join("\n").trim()].filter(Boolean).join("\n\n"),
        });
      } else if (lines.length === 1 && isHeadingLine(first)) {
        blocks.push({ id: createId(), type: "text", content: formatHeading(first) });
      } else {
        blocks.push({ id: createId(), type: "text", content: piece });
      }
    }
  }
  return blocks;
}
