/**
 * Regression checks for equation recognition on scanned formula sheets and text imports.
 * Run with: npx tsx scripts/check-ocr-equations.ts
 */
import assert from "node:assert/strict";
import katex from "katex";
import { ocrToLessonBlocks, ocrToTextContent } from "../src/lib/lesson-ocr";

// Typical Tesseract output for a low-resolution GCE Additional Mathematics formula sheet.
const formulaSheet = [
  "4049 ADDITIONAL MATHEMATICS GCE ORDINARY LEVEL SYLLABUS",
  "MATHEMATICAL FORMULAE",
  "I. ALGEBRA",
  "Owadratic Equation",
  "For the equation ax® + bx + ¢=0",
  "sin® A+cos® A=1",
  "sec' A=1+tan® 4",
  "cose' A=1+cot® A",
  "sin(A + B) = sin A cos Bt cos Asin B",
  "<cos(A + 8) = cos Acos BF sin Asin 8B",
  "tanAttan B",
  "$in 24 =2sin Acos A",
  "cos2A=cos® A-sin? A=2cos® A-1=1-2sin' A",
  "l-tan® 4",
].join("\n");

const otherSamples = [
  "Quadratic equations\nE=mc2andy=ax2+bx +c\na2 +b2=c2",
  "A quadratic has the form y = ax² + bx + c, where Δ = b² - 4ac.\n\nx = (-b ± √(b² - 4ac)) / 2a",
  "Einstein showed E = mc\"2, and the slope is m = (y2 - y1)/(x2 - x1).\n\nPhotosynthesis: 6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂.",
  "The area is A = πr² and the volume is V = 4/3 πr³.",
];

const expected = [
  "\\sin^{2} A+\\cos^{2} A=1",
  "\\sec^{2} A=1+\\tan^{2} A",
  "\\csc^{2} A=1+\\cot^{2} A",
  "\\sin(A + B) = \\sin A \\cos B + \\cos A \\sin B",
  "\\cos(A + B) = \\cos A \\cos B + \\sin A \\sin B",
  "\\tan A \\pm \\tan B",
  "\\sin 2A =2 \\sin A \\cos A",
  "\\cos 2A=\\cos^{2} A-\\sin^{2} A=2 \\cos^{2} A-1=1-2 \\sin^{2} A",
  "1-\\tan^{2} A",
];

const prepared = ocrToTextContent(formulaSheet, { equationsAsBlocks: false });
const allLaTeX = [
  ...prepared.equations,
  ...ocrToLessonBlocks(formulaSheet)
    .filter((block) => block.type === "math" && "content" in block)
    .map((block) => ("content" in block ? (block.content ?? "") : "")),
];
for (const equation of expected) {
  assert.ok(
    allLaTeX.includes(equation),
    `Expected equation ${JSON.stringify(equation)} in ${JSON.stringify(allLaTeX)}`
  );
}
// Inline equations inside a heading-prefixed paragraph must remain formatted as $...$.
assert.ok(
  prepared.text.includes("$ax^{2} + bx + c=0$"),
  `Expected inline equation in ${JSON.stringify(prepared.text)}`
);
assert.ok(
  ocrToLessonBlocks(formulaSheet).some(
    (block) => "content" in block && (block.content ?? "").includes("ax^{2} + bx + c=0")
  ),
  "Expected inline equation in Text block output"
);

for (const sample of [formulaSheet, ...otherSamples]) {
  const text = ocrToTextContent(sample, { equationsAsBlocks: false });
  const blocks = ocrToLessonBlocks(sample);
  for (const equation of [
    ...text.equations,
    ...blocks
      .filter((block) => block.type === "math" && "content" in block)
      .map((block) => ("content" in block ? (block.content ?? "") : "")),
  ]) {
    assert.doesNotThrow(
      () => katex.renderToString(equation, { throwOnError: true }),
      `Invalid KaTeX output: ${equation}`
    );
  }
}

console.log(`OCR equation checks passed (${expected.length} expected formula-sheet equations, ${otherSamples.length + 1} KaTeX samples).`);
