/**
 * Optional academic terms used to scope reporting. Terms live in
 * Tenant.settings so every workspace can keep its own calendar without a
 * migration. When no terms have been saved, sensible calendar-quarter
 * defaults are used for the current year.
 */
export type AcademicTerm = {
  id: string;
  name: string;
  /** Date-only value in YYYY-MM-DD form. */
  start: string;
  /** Date-only value in YYYY-MM-DD form. */
  end: string;
};

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function isDateOnly(value: unknown): value is string {
  return typeof value === "string" && DATE_ONLY.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export function defaultAcademicTerms(year = new Date().getFullYear()): AcademicTerm[] {
  return [
    { id: "term-1", name: "Term 1", start: `${year}-01-01`, end: `${year}-03-31` },
    { id: "term-2", name: "Term 2", start: `${year}-04-01`, end: `${year}-06-30` },
    { id: "term-3", name: "Term 3", start: `${year}-07-01`, end: `${year}-09-30` },
    { id: "term-4", name: "Term 4", start: `${year}-10-01`, end: `${year}-12-31` },
  ];
}

function parseTerm(value: unknown, index: number): AcademicTerm | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name || !isDateOnly(raw.start) || !isDateOnly(raw.end) || raw.start > raw.end) {
    return null;
  }
  return {
    id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : `term-${index + 1}`,
    name: name.slice(0, 60),
    start: raw.start,
    end: raw.end,
  };
}

export function parseAcademicTerms(
  settings: string | null | undefined,
  now: Date = new Date()
): AcademicTerm[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(settings || "{}");
  } catch {
    return defaultAcademicTerms(now.getFullYear());
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return defaultAcademicTerms(now.getFullYear());
  }
  const terms = (parsed as Record<string, unknown>).terms;
  if (!Array.isArray(terms)) return defaultAcademicTerms(now.getFullYear());

  const valid = terms
    .map((term, index) => parseTerm(term, index))
    .filter((term): term is AcademicTerm => term !== null)
    .slice(0, 8);

  return valid.length > 0 ? valid : defaultAcademicTerms(now.getFullYear());
}

export function withAcademicTerms(
  settings: string | null | undefined,
  terms: AcademicTerm[]
): string {
  let parsed: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(settings || "{}");
    if (value && typeof value === "object" && !Array.isArray(value)) {
      parsed = value as Record<string, unknown>;
    }
  } catch {
    parsed = {};
  }
  return JSON.stringify({ ...parsed, terms });
}

export function resolveAcademicTerm(
  terms: AcademicTerm[],
  termId: string | null | undefined
): AcademicTerm | null {
  if (!termId) return null;
  return terms.find((term) => term.id === termId) ?? null;
}

/** UTC bounds for a date-only term definition. */
export function academicTermBounds(term: AcademicTerm): { from: Date; to: Date } {
  return {
    from: new Date(`${term.start}T00:00:00.000Z`),
    to: new Date(`${term.end}T23:59:59.999Z`),
  };
}

/** Shift a date-only value by whole years while staying on the same calendar day. */
function shiftDateOnly(value: string, years: number): string {
  const date = new Date(`${value}T12:00:00.000Z`);
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return date.toISOString().slice(0, 10);
}

/**
 * Copy a term forward by whole years. The name is kept so schools can reuse
 * familiar labels, while the id gains the target start year to stay unique
 * when both the old and new term remain configured.
 */
export function shiftAcademicTerm(term: AcademicTerm, years = 1): AcademicTerm {
  const start = shiftDateOnly(term.start, years);
  return {
    id: `${term.id}-${start.slice(0, 4)}`,
    name: term.name,
    start,
    end: shiftDateOnly(term.end, years),
  };
}

/** A date-only value rendered safely in any server timezone. */
export function formatAcademicTermDate(value: string): string {
  const date = new Date(`${value}T12:00:00.000Z`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function academicTermLabel(term: AcademicTerm): string {
  return `${formatAcademicTermDate(term.start)} – ${formatAcademicTermDate(term.end)}`;
}
