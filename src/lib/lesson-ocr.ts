/**
 * Map OCR-extracted text (or an imported text file) into editable lesson blocks.
 * Client-safe so the import preview can regenerate blocks after the teacher edits the text.
 *
 * Equations are recognised in plain text and OCR output, cleaned into KaTeX-friendly
 * LaTeX, and exposed both as standalone Mathematics blocks and as $...$ / $$...$$
 * delimiters inside Text blocks.
 */
import { createId, type LessonBlock } from "@/lib/lesson-blocks";

const MAX_BLOCKS = 40;
const MAX_PARAGRAPH_CHARS = 1800;

const SUPERSCRIPTS: Record<string, string> = {
  "⁰": "0",
  "¹": "1",
  "²": "2",
  "³": "3",
  "⁴": "4",
  "⁵": "5",
  "⁶": "6",
  "⁷": "7",
  "⁸": "8",
  "⁹": "9",
};

const SUBSCRIPTS: Record<string, string> = {
  "₀": "0",
  "₁": "1",
  "₂": "2",
  "₃": "3",
  "₄": "4",
  "₅": "5",
  "₆": "6",
  "₇": "7",
  "₈": "8",
  "₉": "9",
};

const SYMBOL_REPLACEMENTS: [RegExp, string][] = [
  [/√\s*\(\s*([^)]+)\s*\)/g, "\\sqrt{$1}"],
  [/√\s*([A-Za-z0-9])/g, "\\sqrt{$1}"],
  [/¼/g, "\\frac{1}{4}"],
  [/½/g, "\\frac{1}{2}"],
  [/¾/g, "\\frac{3}{4}"],
  [/×/g, "\\times "],
  [/÷/g, "\\div "],
  [/±/g, "\\pm "],
  [/∓/g, "\\mp "],
  [/≤/g, "\\leq "],
  [/≥/g, "\\geq "],
  [/≠/g, "\\neq "],
  [/≈/g, "\\approx "],
  [/≡/g, "\\equiv "],
  [/∝/g, "\\propto "],
  [/→/g, "\\to "],
  [/⇒/g, "\\Rightarrow "],
  [/∞/g, "\\infty "],
  [/°/g, "^\\circ "],
  [/π/g, "\\pi "],
  [/θ/g, "\\theta "],
  [/α/g, "\\alpha "],
  [/β/g, "\\beta "],
  [/γ/g, "\\gamma "],
  [/δ/g, "\\delta "],
  [/Δ/g, "\\Delta "],
  [/ε/g, "\\epsilon "],
  [/λ/g, "\\lambda "],
  [/μ/g, "\\mu "],
  [/σ/g, "\\sigma "],
  [/Σ/g, "\\sum "],
  [/Π/g, "\\prod "],
  [/φ/g, "\\phi "],
  [/ω/g, "\\omega "],
  [/Ω/g, "\\Omega "],
  // Common OCR misread of a superscript 2 or 3 as a quote (e.g. "mc"2").
  [/([A-Za-z0-9\)])["'`]{1,2}([0-9])/g, "$1^{$2}"],
];

const CHEMICAL_FORMULAS: [RegExp, string][] = [
  [/\bC6H12O6\b/g, "C_{6}H_{12}O_{6}"],
  [/\bH2SO4\b/g, "H_{2}SO_{4}"],
  [/\bCO2\b/g, "CO_{2}"],
  [/\bH2O2\b/g, "H_{2}O_{2}"],
  [/\bH2O\b/g, "H_{2}O"],
  [/\bO2\b/g, "O_{2}"],
  [/\bO3\b/g, "O_{3}"],
  [/\bN2\b/g, "N_{2}"],
  [/\bSO2\b/g, "SO_{2}"],
  [/\bNO2\b/g, "NO_{2}"],
  [/\bNH3\b/g, "NH_{3}"],
  [/\bCH4\b/g, "CH_{4}"],
];

const LEADING_PROSE =
  /^(?:(?:therefore|thus|hence|so|then|where|when|since|given|if|and|or|with|using|by|from|let|we have|we get|the|answer)\s+)+/i;
const PROSE_STOPWORD =
  /\b(?:for|with|and|is|are|was|were|of|the|by|from|we|then|that|this|when|where|into|over|under|between|given|let|substitute|using|since|because|therefore|thus|hence|which)\b/i;
const MATH_FUNCTION =
  /^(?:sin|cos|tan|sec|cot|csc|cosec|cose|log|ln|lim|sqrt|sum|int|prod|max|min|exp|abs|det|mod)$/i;
const TRIG_FUNCTION =
  /\b(?:sin|cos|tan|sec|cot|csc|cosec|arcsin|arccos|arctan|sinh|cosh|tanh)\b/i;
const TRIG_FUNCTION_GLOBAL =
  /\b(?:sin|cos|tan|sec|cot|csc|cosec|arcsin|arccos|arctan|sinh|cosh|tanh)\b/gi;

const MATH_COMMAND =
  /\\(?:frac|sqrt|int|sum|prod|lim|times|div|cdot|alpha|beta|theta|pi|leq|geq|neq|approx|to|pm|infty|sin|cos|tan|log|ln|exp)/;
const RELATION = /[=≈≠≤≥≡∝→⇒]/;
const RELATION_GLOBAL = /[=≈≠≤≥≡∝→⇒]/g;
const MATH_SYMBOL =
  /[+\-*/^√∫∑∏±×÷≤≥≠≈→⇒∞⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉πθαβγΔΣΩμσλφω]/;
const PROSE_WORD = /\b[A-Za-z]{3,}\b/g;
const MATH_TOKEN =
  /[=≈≠≤≥≡∝→⇒+\-*/^√∫∑∏°⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉πθαβγΔΣΩμσλφω()[\]{},0-9]/g;
// Tight scans sometimes join prose connectors directly onto digits ("mc2andy=...").
const OCR_CONNECTOR = /(\d)(and|where|with|then|thus|hence|so|or|but)(?=[A-Za-z(])/g;

export type OcrSegment =
  | { type: "text"; content: string }
  | { type: "math"; content: string; display: boolean };

function normalize(raw: string) {
  return raw
    .replace(/\r\n?/g, "\n")
    // Page labels added by the OCR service are separators, not lesson headings.
    .replace(/^\s*#{1,3}\s*Page\s+\d+\s*$/gim, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Restore spaces lost when OCR joins a connector word to a trailing digit. */
function restoreOcrSpacing(raw: string) {
  return raw.replace(OCR_CONNECTOR, "$1 $2 ");
}

/**
 * Split run-on OCR equations such as "E=mc2andy=ax2+bx+c" into individual,
 * KaTeX-friendly equations.
 */
export function splitMathEquations(raw: string): string[] {
  const spaced = restoreOcrSpacing(raw.trim().replace(/^\$\$|\$\$$/g, "").replace(/^\$|\$$/g, ""));
  const parts =
    (spaced.match(RELATION_GLOBAL)?.length ?? 0) > 1
      ? spaced.split(/\s+(?:and|where|with|then|thus|hence|so|or|but)\s+/)
      : [spaced];
  return parts
    .map((part) => cleanMath(part))
    .filter((part) => part && (parts.length === 1 || looksLikeMath(part)));
}

/**
 * Repair frequent Tesseract misreads of formula-sheet glyphs and superscripts,
 * e.g. "ax® + bx + ¢=0" or "sin® A+cos® A=1".
 */
function cleanOcrMathGlyphs(raw: string) {
  let value = raw
    .replace(/^[<>{[|]+/, "")
    .replace(/[¢€£]/g, "c")
    .replace(/[—–−]/g, "-")
    .replace(/\b3in\b|\$in\b|\bin(?=\s*2[0-9])/gi, "sin")
    .replace(/\bsind\b/gi, "sin A")
    .replace(/\bl(?=[-+])/g, "1")
    // A radical sign is often read as "V"/"v" before a squared radicand.
    .replace(/\b[Vv]([A-Za-z0-9\)]+[®’‘*?²'])\b/g, "\\sqrt{$1}")
    // In the quadratic formula, "4ac" is often read as "dac" and "±" as "t".
    .replace(/\bdac\b/g, "4ac")
    .replace(/([A-Za-z0-9\)])t(?=\s*(?:\\sqrt|[√Vv][A-Za-z0-9]))/g, "$1 \\pm ")
    // "=" is sometimes read as "w" between squared terms.
    .replace(/\bw(?=[A-Za-z][®’‘*?²'])/g, "= ")
    // Superscript-like glyphs read from ² or ⁿ (excluding "'" after "(" derivatives).
    .replace(/([A-Za-z0-9\)])[®*?ªº](?=[\s+\-=\),.;:]|$)/g, "$1^{2}")
    .replace(
      /([A-Za-z]+)['’‘](?=\s+(?:[A-Z]|[+\-=])|[+\-=)]|$)/g,
      "$1^{2}"
    )
    // In stacked fractions, "±" between repeated trig terms is read as "t"
    // and the space after the first angle disappears ("tanAttan B").
    .replace(/\b(tan|sin|cos)\s*([A-Z])\s*t(\1\s*[A-Z])/gi, "$1 $2 \\pm $3")
    // "+" between a variable and a trig term is often read as "t" or "F".
    .replace(/([A-Za-z\)])t(?=(?:sin|cos|tan|sec|cot|csc|cosec)\b)/gi, "$1 + ")
    // Restore the space dropped before a multiple-angle digit ("cos2A", "sin24").
    .replace(/(?<!\\)\b(sin|cos|tan|sec|cot|csc|cosec)(?=\d)/gi, "$1 ")
    // "A" and "B" in trig formulae are frequently read as "4" or "8".
    .replace(/(\b(?:sin|cos|tan|sec|cot|csc|cosec)\s*)24\b/gi, "$12A")
    .replace(/(\b(?:sin|cos|tan|sec|cot|csc|cosec)(?:\^\{[^}]+\})?\s*)4\b/gi, "$1A")
    .replace(/\}\s+4\s+(?=[A-Za-z])/g, "} + ")
    .replace(/\(\s*([A-Z])\s*\+\s*8\s*\)/g, "($1 + B)");

  // Separate glued trig operands ("Asin B", "2bccos A") and normalise to LaTeX commands.
  value = value
    .replace(/(?<=[A-Za-z0-9\)])(?<!\\)(sin|cos|tan|sec|cot|csc|cosec)\b/gi, " $1")
    .replace(/(?<!\\)\b(?:cosec|cose)\b/gi, "\\csc")
    .replace(/(?<!\\)\b(sin|cos|tan|sec|cot|csc)\b/gi, "\\$1")
    .replace(/(\\(?:sin|cos|tan|sec|cot|csc))(?=[A-Za-z0-9])/g, "$1 ")
    .replace(/([A-Za-z0-9\)])(\\(?:sin|cos|tan|sec|cot|csc))\b/g, "$1 $2")
    .replace(/(\\(?:sin|cos|tan|sec|cot|csc)\s*)8([A-Z])\b/g, "$1$2")
    .replace(/([A-Z\)])[tF](?=\s*\\(?:sin|cos|tan|sec|cot|csc))/g, "$1 +");
  return value;
}

/** Convert unicode math characters and typical OCR artifacts into KaTeX-friendly LaTeX. */
export function cleanMath(raw: string) {
  let value = restoreOcrSpacing(raw)
    .trim()
    .replace(/^\$\$|\$\$$/g, "")
    .replace(/^\$|\$$/g, "")
    .trim();
  value = cleanOcrMathGlyphs(value);
  value = value
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (run) => `^{${[...run].map((c) => SUPERSCRIPTS[c]).join("")}}`)
    .replace(/[₀₁₂₃₄₅₆₇₈₉]+/g, (run) => `_{${[...run].map((c) => SUBSCRIPTS[c]).join("")}}`);
  for (const [pattern, replacement] of CHEMICAL_FORMULAS) {
    value = value.replace(pattern, replacement);
  }
  for (const [pattern, replacement] of SYMBOL_REPLACEMENTS) {
    value = value.replace(pattern, replacement);
  }
  // OCR often drops the caret in x² / mc² / ax², leaving x2 / mc2 / ax2.
  value = value.replace(/([A-Za-z\)])([23])\b/g, "$1^{$2}");
  // Coordinates such as (x2 - x1) are subscripts in the source material.
  value = value.replace(/\b([xy])([12])\b/g, "$1_{$2}");
  // Fractions such as (a + b)/(c + d) or a/b become proper LaTeX fractions.
  value = value.replace(/\(([^()]+)\)\s*\/\s*\(([^()]+)\)/g, "\\frac{$1}{$2}");
  value = value.replace(
    /(?<![\w}])([a-zA-Z0-9])\s*\/\s*([a-zA-Z0-9])(?![\w{])/g,
    "\\frac{$1}{$2}"
  );
  return value.replace(/[ \t]{2,}/g, " ").trim();
}

export function looksLikeMath(chunk: string) {
  const value = chunk.trim();
  if (!value || value.length > 500) return false;
  if (/\$\$[\s\S]+\$\$/.test(value) || /^\$[^$\n]+\$$/.test(value)) return true;
  if (MATH_COMMAND.test(value)) return true;
  if (PROSE_STOPWORD.test(value.replace(/\\[a-zA-Z]+/g, ""))) return false;
  if (!/[A-Za-z0-9πθαβγΔΣΩ]/.test(value)) return false;

  const words = value.match(PROSE_WORD) ?? [];
  const tokens = value.match(MATH_TOKEN) ?? [];
  const hasRelation = RELATION.test(value);
  const hasMathCue =
    MATH_SYMBOL.test(value) || /\b(sin|cos|tan|log|ln|lim|sqrt)\b/i.test(value);

  if (hasRelation && hasMathCue) {
    // Equations such as "E = mc²", "y = mx + c", "6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂",
    // and trig identities such as "sin(A + B) = sin A cos B + cos A sin B".
    const functions = value.match(TRIG_FUNCTION_GLOBAL)?.length ?? 0;
    if (functions && words.length <= 8 && tokens.length + functions * 3 > words.length) {
      return true;
    }
    return words.length <= 3 || tokens.length > words.length * 1.5;
  }
  if (hasRelation && words.length <= 1) return true;
  // Standalone expressions such as "a² + b²", "√(b² - 4ac)", "1 - tan² A".
  if (!hasRelation && hasMathCue) {
    if (tokens.length >= 2 && words.length <= 2 && tokens.length > words.length * 2) return true;
    return Boolean(TRIG_FUNCTION.test(value)) && tokens.length >= 2 && words.length <= 2;
  }
  return false;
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

function formatHeading(line: string) {
  return /^#{1,6}\s+/.test(line) ? line : `## ${line}`;
}

function isListLine(line: string) {
  return /^\s*([-*•]|\d{1,2}[.)])\s+\S/.test(line);
}

type MathSpan = { start: number; end: number; content: string };

/** Find the equation inside a sentence/clause, preserving its position for exact replacement. */
function findMathSpan(clause: string): MathSpan | null {
  const body = clause.replace(/[.,;:!?]+$/, "");
  const trimmed = body.trimStart();
  const leading = body.length - trimmed.length;
  const candidates: { start: number; content: string }[] = [
    { start: leading, content: trimmed },
  ];
  const words = trimmed.split(/\s+/);
  for (let skip = 1; skip <= Math.min(7, words.length - 1); skip += 1) {
    const prefix = words.slice(0, skip).join(" ");
    if (!trimmed.startsWith(prefix)) break;
    const rest = trimmed.slice(prefix.length);
    const start = leading + prefix.length + (rest.length - rest.trimStart().length);
    if (rest.trim()) candidates.push({ start, content: rest.trim() });
  }
  for (const candidate of candidates) {
    const cleaned = candidate.content.replace(LEADING_PROSE, "").trim();
    if (!cleaned) continue;
    const firstWord = cleaned.match(/^[A-Za-z]+/)?.[0] ?? "";
    const mathPrefix = firstWord.match(/^(sin|cos|tan|sec|csc|cot|cose|log|ln|lim|sqrt)/i)?.[1] ?? "";
    if (
      firstWord.length >= 3 &&
      !MATH_FUNCTION.test(firstWord) &&
      !MATH_FUNCTION.test(firstWord.slice(0, -1)) &&
      !mathPrefix
    ) {
      continue;
    }
    const offset = candidate.content.indexOf(cleaned);
    const start = candidate.start + Math.max(0, offset);
    const content = cleaned.replace(/[.,;:!?]+$/, "").trim();
    if (content && looksLikeMath(cleanMath(content))) {
      return { start, end: start + content.length, content };
    }
  }
  return null;
}

/** Detect equation-like spans inside a prose line, returning cleaned LaTeX segments. */
function splitInlineMath(piece: string): { text: string; math: boolean }[] {
  const explicit = piece.split(/(\$\$[^$\n]+\$\$|\$[^$\n]+\$)/g).filter(Boolean);
  if (explicit.length > 1) {
    return explicit.map((part) => {
      const display = part.startsWith("$$") && part.endsWith("$$") && part.length > 4;
      const inline = part.startsWith("$") && part.endsWith("$") && part.length > 2;
      const content = display ? part.slice(2, -2) : inline ? part.slice(1, -1) : part;
      return display || (inline && (looksLikeMath(content) || MATH_COMMAND.test(content)))
        ? { text: cleanMath(content), math: true }
        : { text: part, math: false };
    });
  }

  // Split prose at clause punctuation/conjunctions, keeping separators so untouched text is verbatim.
  const tokens: { text: string; separator: boolean }[] = [];
  const separator =
    /([,;:!?]\s*|(?<=\.)\s+(?=[A-Z0-9$])|\b(?:and|but|whereas|since|because)\b\s*)/gi;
  let last = 0;
  for (const match of piece.matchAll(separator)) {
    const index = match.index ?? 0;
    tokens.push({ text: piece.slice(last, index), separator: false });
    tokens.push({ text: match[0], separator: true });
    last = index + match[0].length;
  }
  tokens.push({ text: piece.slice(last), separator: false });

  const parts: { text: string; math: boolean }[] = [];
  const push = (text: string, math: boolean) => {
    if (!text) return;
    const previous = parts[parts.length - 1];
    if (!math && previous && !previous.math) previous.text += text;
    else parts.push({ text, math });
  };

  for (const token of tokens) {
    if (token.separator) {
      push(token.text, false);
      continue;
    }
    const span = findMathSpan(token.text);
    if (!span) {
      push(token.text, false);
      continue;
    }
    push(token.text.slice(0, span.start), false);
    push(cleanMath(span.content), true);
    push(token.text.slice(span.end), false);
  }
  return parts;
}

/** Return the equation when a whole line is a standalone displayed equation. */
function displayMathInLine(line: string): string | null {
  const trimmed = line.trim();
  const explicit = trimmed.match(/^\$\$(.+)\$\$$/);
  if (explicit) return explicit[1];
  const span = findMathSpan(trimmed);
  if (!span) return null;
  const proseBefore = trimmed.slice(0, span.start).replace(LEADING_PROSE, "").trim();
  const proseAfter = trimmed.slice(span.end).replace(/[.,;:!?]+$/, "").trim();
  if (proseBefore || proseAfter) return null;
  return span.content;
}

/** Segment OCR text into prose and equations while preserving reading order. */
export function extractMathSegments(raw: string): OcrSegment[] {
  const text = normalize(raw);
  if (!text) return [];

  const segments: OcrSegment[] = [];
  const pushText = (content: string) => {
    const trimmed = content.trim();
    if (!trimmed) return;
    const last = segments[segments.length - 1];
    if (last?.type === "text") last.content = `${last.content}\n${trimmed}`;
    else segments.push({ type: "text", content: trimmed });
  };

  function addParagraph(paragraph: string) {
    const lines = paragraph.split("\n");
    let buffer: string[] = [];
    let size = 0;

    const addInlineMath = (content: string) => {
      for (const line of content.split("\n")) {
        for (const segment of splitInlineMath(line)) {
          if (segment.math) {
            for (const equation of splitMathEquations(segment.text)) {
              segments.push({ type: "math", content: equation, display: false });
            }
          } else {
            pushText(segment.text);
          }
        }
      }
    };

    const flush = () => {
      const joined = buffer.join("\n").trim();
      buffer = [];
      size = 0;
      if (!joined) return;
      const parts = joined.split("\n");
      const first = parts[0]?.trim() ?? "";
      if (lines.length > 1 && isHeadingLine(first)) {
        pushText(formatHeading(first));
        const body = parts.slice(1).join("\n").trim();
        if (body) addInlineMath(body);
      } else {
        addInlineMath(joined);
      }
    };

    for (const line of lines) {
      const mathLine = displayMathInLine(line);
      const lineSize = line.length + 1;
      if (buffer.length && (size + lineSize > MAX_PARAGRAPH_CHARS || mathLine || (!isListLine(line) && isHeadingLine(line)))) {
        flush();
      }
      if (mathLine) {
        for (const equation of splitMathEquations(mathLine)) {
          segments.push({ type: "math", content: equation, display: true });
        }
        continue;
      }
      buffer.push(line);
      size += lineSize;
    }
    flush();
    // Paragraphs remain separated by a blank line.
    const last = segments[segments.length - 1];
    if (last?.type === "text" && !last.content.endsWith("\n\n")) {
      last.content = `${last.content}\n\n`;
    }
  }

  for (const paragraph of text.split(/\n\s*\n/)) {
    addParagraph(paragraph);
  }
  return segments
    .map((segment): OcrSegment =>
      segment.type === "text"
        ? { type: "text", content: segment.content.trim() }
        : segment
    )
    .filter((segment) => segment.type === "math" || segment.content);
}

function textPieceToBlocks(piece: string): LessonBlock[] {
  const lines = piece.split("\n").map((line) => line.trimEnd());
  const listLines = lines.filter((line) => isListLine(line)).length;
  if (lines.length >= 2 && listLines >= lines.length / 2) {
    return [{ id: createId(), type: "text", content: piece }];
  }
  const first = lines[0]?.trim() ?? "";
  if (lines.length > 1 && isHeadingLine(first)) {
    return [
      {
        id: createId(),
        type: "text",
        content: [formatHeading(first), lines.slice(1).join("\n").trim()].filter(Boolean).join("\n\n"),
      },
    ];
  }
  if (lines.length === 1 && isHeadingLine(first)) {
    return [{ id: createId(), type: "text", content: formatHeading(first) }];
  }
  return [{ id: createId(), type: "text", content: piece }];
}

export function ocrToLessonBlocks(raw: string): LessonBlock[] {
  const blocks: LessonBlock[] = [];
  for (const segment of extractMathSegments(raw)) {
    if (blocks.length >= MAX_BLOCKS) return blocks;
    if (segment.type === "math") {
      blocks.push({ id: createId(), type: "math", title: "Mathematics", content: segment.content });
    } else {
      blocks.push(...textPieceToBlocks(segment.content));
    }
  }
  return blocks.slice(0, MAX_BLOCKS);
}

/**
 * Prepare cleaned text for a single Text block. Display equations can either stay
 * as $$...$$ in the text or be returned separately for Mathematics blocks.
 */
export function ocrToTextContent(
  raw: string,
  options: { equationsAsBlocks?: boolean } = {}
): { text: string; equations: string[] } {
  const equations: string[] = [];
  const paragraphs: string[] = [];
  for (const paragraph of normalize(raw).split(/\n\s*\n/)) {
    const lines: string[] = [];
    for (const line of paragraph.split("\n")) {
      const display = displayMathInLine(line);
      if (display) {
        for (const content of splitMathEquations(display)) {
          equations.push(content);
          if (!options.equationsAsBlocks) lines.push(`$$\n${content}\n$$`);
        }
        continue;
      }
      const rendered = splitInlineMath(line)
        .map((part) =>
          part.math
            ? splitMathEquations(part.text).map((eq) => `$${eq}$`).join(" ")
            : part.text
        )
        .join("")
        .trim();
      if (rendered) lines.push(rendered);
    }
    if (lines.length) paragraphs.push(lines.join("\n"));
  }
  return { text: paragraphs.join("\n\n").trim(), equations };
}
