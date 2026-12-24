"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  FileText,
  FileUp,
  Image as ImageIcon,
  Loader2,
  ScanText,
  Sparkles,
} from "lucide-react";
import { OverlayModal } from "@/components/OverlayModal";
import { ocrToLessonBlocks, ocrToTextContent } from "@/lib/lesson-ocr";
import {
  createId,
  insertLessonBlocks,
  type LessonBlock,
} from "@/lib/lesson-blocks";
import { cn } from "@/lib/utils";

const ACCEPT =
  ".pdf,.png,.jpg,.jpeg,.webp,.bmp,.gif,.tif,.tiff,application/pdf,image/*,.txt,.md,text/plain,text/markdown";
const MAX_BYTES = 12 * 1024 * 1024;
const MAX_TEXT_BYTES = 1024 * 1024;
const OCR_FILE = /\.(pdf|png|jpe?g|webp|bmp|gif|tiff?)$/i;

type Source = "upload" | "attachment" | "text-file";
type Placement = "replace" | "append" | "blocks";

type OcrResponse = {
  text: string;
  blocks: LessonBlock[];
  pageCount: number;
  warnings?: string[];
  attachment?: { id: string; url: string; name: string } | null;
};

export type OcrApplyPayload = {
  text: string;
  equations: string[];
  blocks: LessonBlock[];
  placement: Placement;
  sourceName: string;
};

export function LessonOcrImport({
  lessonId,
  courseId,
  attachments = [],
  mode = "text-block",
  onApply,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
  triggerClassName = "btn-ghost btn-sm",
  triggerLabel,
}: {
  lessonId: string;
  courseId: string;
  attachments?: { id: string; name: string; kind: string }[];
  mode?: "text-block" | "append";
  onApply?: (payload: OcrApplyPayload) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
  triggerClassName?: string;
  triggerLabel?: string;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = typeof controlledOpen === "boolean";
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    if (!isControlled) setInternalOpen(next);
    onOpenChange?.(next);
  };
  const [source, setSource] = useState<Source>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [attachmentId, setAttachmentId] = useState("");
  const [saveAttachment, setSaveAttachment] = useState(true);
  const [includeScanImages, setIncludeScanImages] = useState(false);
  const [recogniseEquations, setRecogniseEquations] = useState(true);
  const [equationsAsBlocks, setEquationsAsBlocks] = useState(true);
  const [placement, setPlacement] = useState<Placement>("replace");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<OcrResponse | null>(null);
  const [sourceName, setSourceName] = useState("");
  const [editedText, setEditedText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const ocrAttachments = useMemo(
    () => attachments.filter((item) => OCR_FILE.test(item.name)),
    [attachments]
  );

  const prepared = useMemo(() => {
    if (!editedText.trim()) return { text: "", equations: [] as string[], blocks: [] as LessonBlock[] };
    if (!recogniseEquations) {
      return { text: editedText.trim(), equations: [] as string[], blocks: [] as LessonBlock[] };
    }
    const asBlocks = ocrToTextContent(editedText, { equationsAsBlocks: equationsAsBlocks });
    return {
      text: asBlocks.text,
      equations: asBlocks.equations,
      blocks: ocrToLessonBlocks(editedText),
    };
  }, [editedText, recogniseEquations, equationsAsBlocks]);

  const isImageSource =
    source === "upload"
      ? Boolean(file && OCR_FILE.test(file.name) && !/\.pdf$/i.test(file.name))
      : Boolean(
          ocrAttachments.find((item) => item.id === attachmentId)?.name &&
            !/\.pdf$/i.test(ocrAttachments.find((item) => item.id === attachmentId)?.name ?? "")
        );

  function reset() {
    setSource("upload");
    setFile(null);
    setAttachmentId("");
    setError("");
    setResult(null);
    setEditedText("");
    setSourceName("");
    if (inputRef.current) inputRef.current.value = "";
  }

  async function extract() {
    setError("");
    setResult(null);
    if (source === "text-file") {
      if (!file) {
        setError("Choose a .txt or .md file first.");
        return;
      }
      if (file.size > MAX_TEXT_BYTES) {
        setError("Text file is too large (max 1 MB).");
        return;
      }
      setBusy(true);
      try {
        const text = await file.text();
        setResult({ text, blocks: [], pageCount: 0 });
        setEditedText(text);
        setSourceName(file.name);
      } catch {
        setError("That text file could not be read.");
      } finally {
        setBusy(false);
      }
      return;
    }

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
      setSourceName(source === "upload" ? (file?.name ?? "Scan") : (ocrAttachments.find((item) => item.id === attachmentId)?.name ?? "Attachment"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "OCR failed");
    } finally {
      setBusy(false);
    }
  }

  function apply() {
    if (!result) return;
    const blocks: LessonBlock[] = recogniseEquations
      ? prepared.blocks.length
        ? prepared.blocks
        : ocrToLessonBlocks(editedText)
      : editedText.trim()
        ? [{ id: createId(), type: "text", content: editedText.trim() }]
        : [];
    if (
      (mode === "append" || placement === "blocks") &&
      includeScanImages &&
      isImageSource &&
      result.attachment?.url
    ) {
      blocks.push({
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
    const payload: OcrApplyPayload = {
      text: prepared.text,
      equations: equationsAsBlocks ? prepared.equations : [],
      blocks,
      placement: mode === "append" ? "blocks" : placement,
      sourceName,
    };
    if (!payload.text && !payload.blocks.length) {
      setError("There is no extracted text to add. Edit the text or try a clearer scan.");
      return;
    }
    if (onApply) {
      onApply(payload);
    } else {
      insertLessonBlocks(payload.blocks);
    }
    setOpen(false);
    reset();
  }

  const equationCount = prepared.equations.length;
  const accept = source === "text-file" ? ".txt,.md,.markdown,text/plain,text/markdown" : ACCEPT;

  return (
    <>
      {!hideTrigger && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={cn(triggerClassName, "gap-1")}
          title={
            mode === "text-block"
              ? "OCR or import a text file into this Text block, with equation recognition"
              : "Extract editable lesson content from a scanned PDF or image"
          }
        >
          <ScanText className="size-3.5" />
          {triggerLabel ?? (mode === "text-block" ? "OCR / import text" : "Import from scan")}
        </button>
      )}

      <OverlayModal
        open={open}
        onClose={() => {
          if (!busy) {
            setOpen(false);
            reset();
          }
        }}
        title={mode === "text-block" ? "OCR option for Text block" : "Import lesson content with OCR"}
        subtitle="Read a scanned PDF, image or text file into editable text and recognise equations."
        size="lg"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {result
                ? `${result.pageCount ? `${result.pageCount} page${result.pageCount === 1 ? "" : "s"} · ` : ""}${editedText.length.toLocaleString()} characters · ${equationCount} equation${equationCount === 1 ? "" : "s"} detected`
                : "Scanned PDFs: first 8 pages · up to 12 MB · text files up to 1 MB"}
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
                <button type="button" onClick={apply} className="btn-primary btn-sm">
                  <Check className="size-3.5" />{" "}
                  {mode === "append" || placement === "blocks"
                    ? `Add ${prepared.blocks.length || 1} blocks`
                    : "Apply to text block"}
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
                  ) : source === "text-file" ? (
                    <FileText className="size-3.5" />
                  ) : (
                    <Sparkles className="size-3.5" />
                  )}
                  {busy ? "Reading…" : source === "text-file" ? "Load text file" : "Extract text"}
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
              className={source === "upload" ? "btn-primary btn-sm" : "btn-secondary btn-sm"}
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
              className={source === "attachment" ? "btn-primary btn-sm" : "btn-secondary btn-sm"}
            >
              <ImageIcon className="size-3.5" /> Existing attachment ({ocrAttachments.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setSource("text-file");
                setResult(null);
                setError("");
              }}
              className={source === "text-file" ? "btn-primary btn-sm" : "btn-secondary btn-sm"}
            >
              <FileText className="size-3.5" /> Text file (.txt / .md)
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <span className="label">
              {source === "text-file" ? "Text or Markdown file" : "Scanned document"}
            </span>
            <input
              ref={inputRef}
              type="file"
              accept={accept}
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
                <FileUp className="size-3.5" />{" "}
                {file ? "Choose a different file" : source === "text-file" ? "Choose .txt or .md" : "Choose PDF or image"}
              </button>
              <span className="min-w-0 flex-1 truncate text-xs text-slate-600">
                {file ? `${file.name} · ${(file.size / 1024).toFixed(0)} KB` : "No file selected"}
              </span>
            </div>
            {source === "upload" && (
              <label className="mt-3 flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={saveAttachment}
                  onChange={(event) => setSaveAttachment(event.target.checked)}
                  className="size-4"
                />
                Keep the scan as a lesson attachment for learners
              </label>
            )}
            {source === "attachment" && (
              <>
                <label className="label mt-3" htmlFor="ocr-attachment">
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
              </>
            )}
            <p className="mt-2 text-[11px] text-slate-400">
              {source === "text-file"
                ? "UTF-8 text or Markdown · up to 1 MB"
                : "PNG, JPG, WebP, BMP, GIF, TIFF or PDF · up to 12 MB · English text"}
            </p>
          </div>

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

          <div className="space-y-2 rounded-xl border border-violet-100 bg-violet-50/60 px-4 py-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-violet-700">
              Equation recognition
            </p>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={recogniseEquations}
                onChange={(event) => setRecogniseEquations(event.target.checked)}
                className="size-4"
              />
              Recognise equations and format them with LaTeX (e.g. x², √, fractions, chemical formulas)
            </label>
            {mode === "text-block" && recogniseEquations && (
              <>
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={equationsAsBlocks}
                    onChange={(event) => setEquationsAsBlocks(event.target.checked)}
                    className="size-4"
                  />
                  Put displayed equations in separate Mathematics blocks after this Text block
                </label>
                <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-700">
                  <span>Placement:</span>
                  {(
                    [
                      ["replace", "Replace text block"],
                      ["append", "Append to text block"],
                      ["blocks", "Insert as new blocks"],
                    ] as [Placement, string][]
                  ).map(([value, label]) => (
                    <label key={value} className="flex items-center gap-1.5">
                      <input
                        type="radio"
                        name="ocr-placement"
                        checked={placement === value}
                        onChange={() => setPlacement(value)}
                        className="size-3.5"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </>
            )}
          </div>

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
                  Extracted text — review and fix before applying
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
                {equationCount > 0
                  ? `${equationCount} displayed equation${equationCount === 1 ? "" : "s"} recognised; inline equations are formatted as $…$ inside the text.`
                  : "Inline equations are formatted as $…$ inside the text when equation recognition is on."}
              </p>
            </div>
          )}
        </div>
      </OverlayModal>
    </>
  );
}
