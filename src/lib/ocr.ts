import "server-only";

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { createWorker } from "tesseract.js";

const execFileAsync = promisify(execFile);

export const OCR_MAX_BYTES = 12 * 1024 * 1024; // 12 MB
export const OCR_MAX_PAGES = 8;
export const OCR_MAX_TEXT_CHARS = 100_000;

const OCR_EXTENSIONS = new Set([
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "bmp",
  "gif",
  "tif",
  "tiff",
]);

const IMAGE_MAGIC = [
  [0x89, 0x50, 0x4e, 0x47], // PNG
  [0xff, 0xd8, 0xff], // JPEG
  [0x47, 0x49, 0x46, 0x38], // GIF
  [0x52, 0x49, 0x46, 0x46], // WEBP (RIFF)
  [0x42, 0x4d], // BMP
  [0x49, 0x49, 0x2a, 0x00], // TIFF little-endian
  [0x4d, 0x4d, 0x00, 0x2a], // TIFF big-endian
];

export type OcrPage = { page: number; text: string };

export type OcrResult = {
  pages: OcrPage[];
  text: string;
  pageCount: number;
  warnings: string[];
};

export function ocrExtensionOf(name: string) {
  return (name.split(".").pop() ?? "").toLowerCase();
}

export function isOcrSupported(name: string) {
  return OCR_EXTENSIONS.has(ocrExtensionOf(name));
}

export function assertOcrFile(file: { name: string; size: number }) {
  if (!isOcrSupported(file.name)) {
    throw new Error("Choose a scanned PDF or image (PNG, JPG, WebP, BMP, GIF, TIFF).");
  }
  if (file.size < 16) {
    throw new Error("That file is empty or too small to scan.");
  }
  if (file.size > OCR_MAX_BYTES) {
    throw new Error(`Scan is too large (max ${Math.round(OCR_MAX_BYTES / 1024 / 1024)} MB).`);
  }
}

function hasMagic(buffer: Buffer, signature: number[]) {
  return signature.every((byte, index) => buffer[index] === byte);
}

function assertMagic(buffer: Buffer, ext: string) {
  const valid =
    ext === "pdf"
      ? buffer.subarray(0, 5).toString("ascii") === "%PDF-"
      : IMAGE_MAGIC.some((signature) => hasMagic(buffer, signature));
  if (!valid) {
    throw new Error("The file contents do not match a PDF or image file.");
  }
}

async function pdftoppmAvailable() {
  try {
    await execFileAsync("pdftoppm", ["-v"], { timeout: 5_000 });
    return true;
  } catch {
    return false;
  }
}

async function renderPdfPages(buffer: Buffer) {
  if (!(await pdftoppmAvailable())) {
    throw new Error(
      "PDF scanning needs the pdftoppm utility on the server. Convert the PDF to page images or ask your administrator to install poppler-utils."
    );
  }

  const tempDir = await mkdtemp(path.join(os.tmpdir(), "nkanyezi-ocr-"));
  const pdfPath = path.join(tempDir, "scan.pdf");
  try {
    await writeFile(pdfPath, buffer);

    let totalPages: number | null = null;
    try {
      const { stdout } = await execFileAsync("pdfinfo", [pdfPath], { timeout: 10_000 });
      const match = stdout.match(/^Pages:\s*(\d+)/m);
      if (match) totalPages = Number(match[1]);
    } catch {
      // pdfinfo is optional; pdftoppm still renders the first pages.
    }

    await execFileAsync(
      "pdftoppm",
      ["-png", "-r", "150", "-f", "1", "-l", String(OCR_MAX_PAGES), pdfPath, path.join(tempDir, "page")],
      { timeout: 45_000, maxBuffer: 1024 * 1024 }
    );

    const files = (await readdir(tempDir))
      .filter((name) => /^page-\d+\.png$/i.test(name))
      .sort((a, b) => {
        const left = Number(a.match(/\d+/)?.[0] ?? 0);
        const right = Number(b.match(/\d+/)?.[0] ?? 0);
        return left - right;
      });
    if (!files.length) throw new Error("No readable pages were found in that PDF.");

    const pages = await Promise.all(files.map((name) => readFile(path.join(tempDir, name))));
    const warnings: string[] = [];
    if (totalPages && totalPages > pages.length) {
      warnings.push(`Scanned the first ${pages.length} of ${totalPages} pages.`);
    }
    return { pages, warnings };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

async function normalizeImage(buffer: Buffer): Promise<{ buffer: Buffer; lowResolution: boolean }> {
  const base = sharp(buffer, { limitInputPixels: 40_000_000 })
    .rotate()
    .flatten({ background: "#ffffff" })
    .grayscale();
  const meta = await base.metadata();
  const width = meta.width ?? 0;
  // Small screenshots and formula sheets lose superscripts and fine math glyphs
  // unless they are enlarged before Tesseract sees them.
  if (width > 0 && width < 1600) {
    const scale = Math.min(3.5, 1600 / width);
    const enlarged = await base
      .resize({
        width: Math.round(width * scale),
        height: meta.height ? Math.round(meta.height * scale) : undefined,
        kernel: "lanczos3",
      })
      .normalise()
      .sharpen({ sigma: 1 })
      .png({ compressionLevel: 6 })
      .toBuffer();
    return { buffer: enlarged, lowResolution: width < 900 };
  }
  const normalized = await base
    .resize({ width: 2200, height: 2200, fit: "inside", withoutEnlargement: true })
    .normalise()
    .sharpen({ sigma: 0.8 })
    .png({ compressionLevel: 6 })
    .toBuffer();
  return { buffer: normalized, lowResolution: false };
}

function cleanLine(line: string) {
  return line
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}

function normalizeOcrText(raw: string) {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[ﬁ]/g, "fi")
    .replace(/[ﬂ]/g, "fl")
    .replace(/[‐-―]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .split("\n")
    .map(cleanLine)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function createOcrWorker(options: { maxPages?: number } = {}) {
  const cachePath = path.join(process.cwd(), "storage", "ocr-cache");
  await mkdir(cachePath, { recursive: true }).catch(() => null);

  let langPath: string | undefined;
  const localData = path.join(
    process.cwd(),
    "node_modules",
    "@tesseract.js-data",
    "eng",
    "4.0.0_best_int"
  );
  if (await access(localData).then(() => true, () => false)) {
    langPath = localData;
  }

  const worker = await createWorker("eng", 1, {
    ...(langPath ? { langPath } : {}),
    cachePath,
    gzip: true,
    cacheMethod: "write",
    logger: () => {},
  });
  await worker.setParameters({ preserve_interword_spaces: "1" });
  return { worker, maxPages: options.maxPages ?? OCR_MAX_PAGES };
}

/** Run OCR on a tenant-owned PDF or scanned image. */
export async function extractOcr(input: {
  buffer: Buffer;
  name: string;
  maxPages?: number;
}): Promise<OcrResult> {
  const ext = ocrExtensionOf(input.name);
  assertOcrFile({ name: input.name, size: input.buffer.byteLength });
  assertMagic(input.buffer, ext);

  const warnings: string[] = [];
  const maxPages = Math.max(1, Math.min(input.maxPages ?? OCR_MAX_PAGES, OCR_MAX_PAGES));
  let images: Buffer[];
  if (ext === "pdf") {
    const rendered = await renderPdfPages(input.buffer);
    images = rendered.pages.slice(0, maxPages);
    warnings.push(...rendered.warnings);
    if (rendered.pages.length > maxPages) {
      warnings.push(`Only the first ${maxPages} pages were scanned.`);
    }
  } else {
    const normalized = await normalizeImage(input.buffer);
    images = [normalized.buffer];
    if (normalized.lowResolution) {
      warnings.push("Low-resolution image was enlarged; review superscripts and fractions before applying.");
    }
  }

  const { worker } = await createOcrWorker({ maxPages });
  const pages: OcrPage[] = [];
  try {
    for (let index = 0; index < images.length; index += 1) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const data = await Promise.race([
          worker.recognize(images[index]).then((result) => result.data),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error("OCR timed out on a page.")), 30_000);
          }),
        ]);
        pages.push({ page: index + 1, text: normalizeOcrText(data.text ?? "") });
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  } finally {
    await worker.terminate().catch(() => null);
  }

  let fullText = pages
    .map((page) => (pages.length > 1 ? `## Page ${page.page}\n\n${page.text}` : page.text))
    .filter((part) => part.trim())
    .join("\n\n");
  if (fullText.length > OCR_MAX_TEXT_CHARS) {
    fullText = fullText.slice(0, OCR_MAX_TEXT_CHARS).trimEnd();
    warnings.push(`Extracted text was truncated to ${OCR_MAX_TEXT_CHARS.toLocaleString()} characters.`);
  }
  if (!fullText) {
    warnings.push("No text could be detected. Try a sharper, higher-contrast scan.");
  }

  return { pages, text: fullText, pageCount: images.length, warnings };
}
