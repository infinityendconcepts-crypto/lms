"use client";

import { useMemo, useState } from "react";

const MERGE_FIELDS = [
  { token: "{{name}}", label: "Name" },
  { token: "{{first_name}}", label: "First name" },
  { token: "{{email}}", label: "Email" },
  { token: "{{company}}", label: "Company" },
];

function sampleValue(token: string) {
  switch (token) {
    case "{{name}}":
      return "Jane Doe";
    case "{{first_name}}":
      return "Jane";
    case "{{email}}":
      return "jane@example.com";
    case "{{company}}":
      return "Acme School";
    default:
      return token;
  }
}

function renderPreview(value: string) {
  return MERGE_FIELDS.reduce(
    (out, field) => out.replaceAll(field.token, sampleValue(field.token)),
    value
  );
}

export function MessageComposer({
  id,
  name,
  label = "Message",
  defaultValue = "",
  rows = 6,
  required = true,
  maxLength = 4000,
  placeholder,
  hint,
}: {
  id: string;
  name: string;
  label?: string;
  defaultValue?: string;
  rows?: number;
  required?: boolean;
  maxLength?: number;
  placeholder?: string;
  hint?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  const [preview, setPreview] = useState(false);
  const count = value.length;
  const previewText = useMemo(() => renderPreview(value), [value]);

  function insert(token: string) {
    const el = document.getElementById(id) as HTMLTextAreaElement | null;
    if (!el) {
      setValue((current) => `${current}${token}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const next = `${value.slice(0, start)}${token}${value.slice(end)}`;
    setValue(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    });
  }

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <label className="label mb-0" htmlFor={id}>
          {label}
        </label>
        <div className="flex flex-wrap items-center gap-1">
          {MERGE_FIELDS.map((field) => (
            <button
              key={field.token}
              type="button"
              onClick={() => insert(field.token)}
              className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-brand-300 hover:text-brand-700"
              title={`Insert ${field.token}`}
            >
              {field.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPreview((v) => !v)}
            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-slate-300"
          >
            {preview ? "Edit" : "Preview"}
          </button>
        </div>
      </div>

      {preview ? (
        <div className="min-h-[9rem] whitespace-pre-line rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[12px] leading-5 text-slate-700">
          {previewText || <span className="text-slate-400">Nothing to preview yet.</span>}
        </div>
      ) : (
        <textarea
          id={id}
          name={name}
          rows={rows}
          className="textarea text-[12px]"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          required={required}
          maxLength={maxLength}
        />
      )}

      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
        <span>{hint ?? "Use merge fields to personalise each message."}</span>
        <span className={count > maxLength * 0.9 ? "text-amber-600" : ""}>
          {count}/{maxLength}
        </span>
      </div>
    </div>
  );
}
