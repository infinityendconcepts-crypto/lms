"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  FileUp,
  Image as ImageIcon,
  Loader2,
  ScanText,
  Sparkles,
} from "lucide-react";
import { OverlayModal } from "@/components/OverlayModal";
import { ocrToLessonBlocks } from "@/lib/lesson-ocr";
import {
  createId,
  insertLessonBlocks,
  type LessonBlock,
} from "@/lib/lesson-blocks";

const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.bmp,.gif,.tif,.tiff,application/pdf,image/*";
const MAX_BYTES = 12 * 1024 * 1024;
const OCR_FILE = /\.(pdf|png|jpe?g|webp|bmp|gif|tiff?)$/i;

type OcrResponse = {
  text: string;
  blocks: LessonBlock[];
  pageCount: number;
  warnings?: string[];
  attachment?: { id: string; url: string; name: string } | null;
};

export function LessonOcrImport({
  lessonId,
  courseId,
  attachments = [],
}: {
  lessonId: string;
  courseId: string;
  attachments?: { id: string; name: string; kind: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<"upload" | "attachment">("upload");
  const [file, setFile] = useState<File | null>(null);
  const [attachmentId, setAttachmentId] = useState("");
  const [saveAttachment, setSaveAttachment] = useState(true);
  const [includeScanImages, setIncludeScanImages] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<OcrResponse | null>(null);
  const [editedText, setEditedText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const ocrAttachments = useMemo(
    () => attachments.filter((item) => OCR_FILE.test(item.name)),
    [attachments]
  );

  const blocks = useMemo(() => ocrToLessonBlocks(editedText), [editedText]);
  const isImageSource =
    source === "upload"
      ? Boolean(file && !/\.pdf$/i.test(file.name))
      : Boolean(
          ocrAttachments.find((item) => item.id === attachmentId)?.name &&
            !/\.pdf$/i.test(ocrAttachments.find((item) => item.id === attachmentId)?.name ?? "")
        );

  function reset() {
    setFile(null);
    setAttachmentId("");
    setError("");
    setResult(null);
    setEditedText("");
    if (inputRef.current) inputRef.current.value = "";
  }

  async function extract() {
    setError("");
    setResult(null);
    if (source === "upload") {
      if (!file) {
        setError("Choose a scanned PDF or image first.");
        return;
      }
      if (file.size > MAX_BYTES) {
        setError("Scan is too large (max 12 MB).");
        return;
      }
    } else if (!attachmentId) {
      setError("Choose an existing PDF or image attachment first.");
      return;
    }

    setBusy(true);
    try {
      const body = new FormData();
      body.set("courseId", courseId);
      body.set("lessonId", lessonId);
      body.set("saveAttachment", String(saveAttachment));
      body.set("includeScanImages", String(includeScanImages));
      if (source === "upload" && file) {
        body.set("file", file);
      } else {
        body.set("attachmentId", attachmentId);
      }
      const response = await fetch(`/api/lessons/${lessonId}/ocr`, {
        method: "POST",
        body,
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "OCR failed");
      setResult(json as OcrResponse);
      setEditedText(json.text ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "OCR failed");
    } finally {
      setBusy(false);
    }
  }

  function insert() {
    if (!result) return;
    const incoming = ocrToLessonBlocks(editedText);
    if (includeScanImages && isImageSource && result.attachment?.url) {
      incoming.push({
        id: createId(),
        type: "image",
        title: "Scanned page",
        columns: 1,
        images: [
          {
            id: createId("i"),
            url: result.attachment.url,
            caption: result.attachment.name,
          },
        ],
      });
    }
    if (!incoming.length) {
      setError("There is no extracted text to insert. Edit the text or try a clearer scan.");
      return;
    }
    insertLessonBlocks(incoming);
    setOpen(false);
    reset();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn-secondary btn-sm"
        title="Extract editable lesson content from a scanned PDF or image"
      >
        <ScanText className="size-3.5" /> Import from scan
      </button>

      <OverlayModal
        open={open}
        onClose={() => {
          if (!busy) {
            setOpen(false);
            reset();
          }
        }}
        title="Import lesson content with OCR"
        subtitle="Read a scanned PDF or photo into editable text, headings and equations."
        size="lg"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {result
                ? `${result.pageCount} page${result.pageCount === 1 ? "" : "s"} · ${editedText.length.toLocaleString()} characters · ${blocks.length} block${blocks.length === 1 ? "" : "s"}`
                : "Scanned PDFs: first 8 pages · up to 12 MB"}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={busy}
                className="btn-ghost btn-sm"
              >
                Cancel
              </button>
              {result ? (
                <button
                  type="button"
                  onClick={insert}
                  className="btn-primary btn-sm"
                >
                  <Check className="size-3.5" /> Add {blocks.length + (includeScanImages && isImageSource && result.attachment?.url ? 1 : 0)} blocks
                </button>
              ) : (
                <button
                  type="button"
                  onClick={extract}
                  disabled={busy}
                  className="btn-primary btn-sm"
                >
                  {busy ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="size-3.5" />
                  )}
                  {busy ? "Reading scan…" : "Extract text"}
                </button>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setSource("upload");
                setResult(null);
                setError("");
              }}
              className={
                source === "upload"
                  ? "btn-primary btn-sm"
                  : "btn-secondary btn-sm"
              }
            >
              <FileUp className="size-3.5" /> Upload a scan
            </button>
            <button
              type="button"
              onClick={() => {
                setSource("attachment");
                setResult(null);
                setError("");
              }}
              className={
                source === "attachment"
                  ? "btn-primary btn-sm"
                  : "btn-secondary btn-sm"
              }
            >
              <ImageIcon className="size-3.5" /> Existing attachment ({ocrAttachments.length})
            </button>
          </div>

          {source === "upload" ? (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <span className="label">Scanned document</span>
              <input
                ref={inputRef}
                type="file"
                accept={ACCEPT}
                className="hidden"
                onChange={(event) => {
                  setFile(event.target.files?.[0] ?? null);
                  setResult(null);
                  setError("");
                }}
              />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={busy}
                  className="btn-secondary btn-sm"
                >
                  <FileUp className="size-3.5" /> {file ? "Choose a different file" : "Choose PDF or image"}
                </button>
                <span className="min-w-0 flex-1 truncate text-xs text-slate-600">
                  {file ? `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MB` : "No file selected"}
                </span>
              </div>
              <label className="mt-3 flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={saveAttachment}
                  onChange={(event) => setSaveAttachment(event.target.checked)}
                  className="size-4"
                />
                Keep the scan as a lesson attachment for learners
              </label>
              <p className="mt-2 text-[11px] text-slate-400">
                PNG, JPG, WebP, BMP, GIF, TIFF or PDF · up to 12 MB · English text
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <label className="label" htmlFor="ocr-attachment">
                Lesson or course file
              </label>
              <select
                id="ocr-attachment"
                value={attachmentId}
                onChange={(event) => {
                  setAttachmentId(event.target.value);
                  setResult(null);
                  setError("");
                }}
                disabled={busy}
                className="select w-full text-xs"
              >
                <option value="">Select a PDF or image…</option>
                {ocrAttachments.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              {!ocrAttachments.length && (
                <p className="mt-2 text-[11px] text-slate-400">
                  Upload a PDF or image to this lesson first, then scan it here.
                </p>
              )}
            </div>
          )}

          {isImageSource && (
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={includeScanImages}
                onChange={(event) => setIncludeScanImages(event.target.checked)}
                className="size-4"
              />
              Include the scanned image as an image gallery block
            </label>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-800">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {result?.warnings?.length ? (
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-sky-800">
              {result.warnings.join(" ")}
            </div>
          ) : null}

          {result && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="label mb-0" htmlFor="ocr-text">
                  Extracted text — review and fix before adding
                </label>
                <button
                  type="button"
                  onClick={reset}
                  className="text-[11px] font-semibold text-brand-600 hover:underline"
                >
                  Scan another file
                </button>
              </div>
              <textarea
                id="ocr-text"
                value={editedText}
                onChange={(event) => setEditedText(event.target.value)}
                rows={12}
                className="input resize-y font-mono text-xs leading-5"
                placeholder="No text detected. Try a sharper scan."
              />
              <p className="text-[11px] text-slate-400">
                Added blocks appear at the end of the lesson editor — review them, then save the lesson.
              </p>
            </div>
          )}
        </div>
      </OverlayModal>
    </>
  );
}
