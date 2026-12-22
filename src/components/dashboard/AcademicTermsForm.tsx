"use client";

import { useState, type FormEvent } from "react";
import { CalendarDays, Copy, Plus, Trash2 } from "lucide-react";
import { SubmitButton } from "@/components/SubmitButton";
import { Badge } from "@/components/ui";
import { updateAcademicTermsAction } from "@/lib/actions/tenant";
import { shiftAcademicTerm, type AcademicTerm } from "@/lib/terms";

type DraftTerm = {
  key: string;
  id: string;
  name: string;
  start: string;
  end: string;
  saved: boolean;
};

function blankRow(key: string): DraftTerm {
  return { key, id: "", name: "", start: "", end: "", saved: false };
}

function isBlank(row: DraftTerm) {
  return !row.name.trim() && !row.start && !row.end;
}

const selectedRowClass =
  "grid gap-3 rounded-xl border border-slate-100 bg-slate-50/50 p-3 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:items-center sm:border-0 sm:bg-transparent sm:p-0";

export function AcademicTermsForm({ terms }: { terms: AcademicTerm[] }) {
  const [rows, setRows] = useState<DraftTerm[]>(() => [
    ...terms.map((term, index) => ({
      key: `saved-${term.id}-${index}`,
      id: term.id,
      name: term.name,
      start: term.start,
      end: term.end,
      saved: true,
    })),
    blankRow("new-0"),
    blankRow("new-1"),
  ]);
  const [notice, setNotice] = useState("");
  const configuredCount = terms.length;
  const hasSomething = rows.some((row) => !isBlank(row));

  function update(index: number, patch: Partial<DraftTerm>) {
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    setNotice("");
  }

  function removeRow(index: number) {
    const row = rows[index];
    if (!row) return;
    if (
      row.saved &&
      !window.confirm(
        `Remove saved term "${row.name.trim() || "Untitled term"}"? It will be removed when you save.`
      )
    ) {
      return;
    }
    setRows((prev) => {
      const next = prev.filter((_, i) => i !== index);
      return next.length ? next : [blankRow(`new-${Date.now()}`)];
    });
    setNotice(row.saved ? "Term removed. Save to apply the change." : "");
  }

  function addRow() {
    setRows((prev) => [...prev, blankRow(`new-${Date.now()}-${prev.length}`)]);
    setNotice("");
  }

  function copyForward() {
    const source = rows.filter((row) => !isBlank(row));
    if (!source.length) {
      setNotice("Add or save at least one term before copying.");
      return;
    }

    const existing = new Set(
      rows
        .filter((row) => !isBlank(row))
        .map((row) => `${row.name.trim()}|${row.start}|${row.end}`)
    );
    const copies: DraftTerm[] = [];

    source.forEach((row, index) => {
      if (!row.name.trim() || !row.start || !row.end) return;
      const shifted = shiftAcademicTerm(
        {
          id: row.id || `term-${index + 1}`,
          name: row.name.trim(),
          start: row.start,
          end: row.end,
        },
        1
      );
      const fingerprint = `${shifted.name}|${shifted.start}|${shifted.end}`;
      if (existing.has(fingerprint)) return;
      existing.add(fingerprint);
      copies.push({
        key: `copy-${Date.now()}-${index}`,
        id: shifted.id,
        name: shifted.name,
        start: shifted.start,
        end: shifted.end,
        saved: false,
      });
    });

    if (!copies.length) {
      setNotice("Next year's copies are already in the form, or a name or date is missing.");
      return;
    }

    setRows((prev) => [
      ...prev.filter((row) => !isBlank(row)),
      ...copies,
      blankRow(`new-${Date.now()}-end`),
    ]);
    setNotice(
      `Added ${copies.length} term${copies.length === 1 ? "" : "s"} for the following year. Review the dates, then save.`
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const cleared = rows.filter((row) => row.saved && isBlank(row));
    if (!cleared.length) return;
    const labels = cleared.map((row) => row.name.trim() || "Untitled term").join(", ");
    const confirmed = window.confirm(
      `Remove ${cleared.length === 1 ? "the saved term" : "these saved terms"} ${labels} when saving?`
    );
    if (!confirmed) event.preventDefault();
  }

  return (
    <form
      action={updateAcademicTermsAction}
      onSubmit={handleSubmit}
      className="card-pad grid gap-4 lg:col-span-2"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <CalendarDays className="size-4 text-slate-400" /> Academic terms
          </h2>
          <p className="mt-1 max-w-2xl text-[11px] leading-5 text-slate-500">
            Optional. Define the terms used by reporting so you can summarise performance for a
            specific term while keeping all-time reporting available.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="slate">{configuredCount} configured</Badge>
          <button
            type="button"
            onClick={copyForward}
            className="btn-secondary btn-sm"
            disabled={!hasSomething}
            title="Add a copy of each term above, shifted forward by one year"
          >
            <Copy className="size-3.5" /> Copy +1 year
          </button>
        </div>
      </div>

      <p className="text-[10px] leading-4 text-slate-400">
        Copy +1 year adds editable rows below for the next academic year. Nothing is saved until
        you choose Save terms.
      </p>

      <div className="grid gap-3">
        <div className="hidden gap-3 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 sm:grid sm:grid-cols-[1.4fr_1fr_1fr_auto]">
          <span>Term name</span>
          <span>Start date</span>
          <span>End date</span>
          <span className="w-8" />
        </div>
        {rows.map((row, index) => (
          <div key={row.key} className={selectedRowClass}>
            <input type="hidden" name="termId" value={row.id} />
            <input
              name="termName"
              value={row.name}
              onChange={(event) => update(index, { name: event.target.value })}
              placeholder={row.saved ? "Term name" : "Add another term…"}
              maxLength={60}
              aria-label={`Term ${index + 1} name`}
              className="input"
            />
            <input
              name="termStart"
              type="date"
              value={row.start}
              onChange={(event) => update(index, { start: event.target.value })}
              aria-label={`Term ${index + 1} start date`}
              className="input"
            />
            <input
              name="termEnd"
              type="date"
              value={row.end}
              onChange={(event) => update(index, { end: event.target.value })}
              aria-label={`Term ${index + 1} end date`}
              className="input"
            />
            <button
              type="button"
              onClick={() => removeRow(index)}
              className="justify-self-end rounded-md p-1.5 text-slate-300 transition hover:bg-rose-50 hover:text-rose-600"
              title={row.saved ? "Remove saved term" : "Remove row"}
              aria-label={`Remove ${row.name.trim() || "term"}`}
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        ))}
      </div>

      {notice && <p className="text-[11px] font-medium text-emerald-600">{notice}</p>}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={addRow} className="btn-ghost btn-sm">
            <Plus className="size-3.5" /> Add term
          </button>
          <p className="max-w-lg text-[10px] leading-4 text-slate-400">
            Clear every field in a saved row to remove it, or use the trash button. Removing a saved
            term asks for confirmation before saving. Reporting falls back to calendar quarters
            until terms are saved.
          </p>
        </div>
        <SubmitButton pendingText="Saving…">Save terms</SubmitButton>
      </div>
    </form>
  );
}
