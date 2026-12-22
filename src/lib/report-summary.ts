/**
 * Reusable plain-text report summary shared by the manual email action and
 * export metadata. Keeping this outside the email layer makes it safe to use
 * from route handlers and server actions without pulling in SMTP code.
 */
import type { WorkspaceReport } from "@/lib/reporting";
import { academicTermLabel, type AcademicTerm } from "@/lib/terms";
import { formatDate } from "@/lib/utils";

export type ReportSummaryContext = {
  tenantName: string;
  courseTitle?: string | null;
  term?: AcademicTerm | null;
  reportUrl?: string | null;
};

export function reportTermMetadata(term: AcademicTerm | null | undefined) {
  return {
    name: term?.name ?? "All time",
    start: term?.start ?? "",
    end: term?.end ?? "",
    label: term ? `${term.name} (${academicTermLabel(term)})` : "All time",
  };
}

export function buildReportSummaryEmail(
  report: WorkspaceReport,
  context: ReportSummaryContext
): { subject: string; body: string } {
  const term = reportTermMetadata(context.term);
  const scope = context.courseTitle ?? "Whole workspace";
  const generated = formatDate(report.generatedAt, true);
  const topCourses = report.courseRows
    .slice()
    .sort((a, b) => b.learners - a.learners || b.averageScore - a.averageScore)
    .slice(0, 5)
    .map(
      (course) =>
        `- ${course.title}: ${course.learners} learner${course.learners === 1 ? "" : "s"}, ${course.averageScore}% average, ${course.passRate}% pass`
    );

  const lines = [
    `${context.tenantName} report summary`,
    "",
    `Generated: ${generated}`,
    `Scope: ${scope}`,
    context.term
      ? `Term: ${term.name} (${term.start} to ${term.end})`
      : "Term: All time",
    "",
    `Learners: ${report.learners}`,
    `Courses: ${report.courses}`,
    `Assessments: ${report.assessments}`,
    `Attempts: ${report.attempts} total, ${report.scoredAttempts} scored`,
    `Average score: ${report.averageScore}%`,
    `Pass rate: ${report.passRate}%`,
    `Attendance: ${report.attendanceRate}%`,
    `Lesson completion: ${report.lessonCompletion}%`,
    `Success outlook: ${report.averageOutlook}%`,
    `Grading queue: ${report.pendingGrading} awaiting grading, ${report.inProgress} in progress`,
  ];

  if (topCourses.length > 0) {
    lines.push("", "Courses in scope:", ...topCourses);
  }
  if (context.reportUrl) {
    lines.push("", `Open the live report: ${context.reportUrl}`);
  }
  lines.push("", "This summary was sent manually from the reporting page.");

  return {
    subject: `${context.tenantName} report summary · ${term.label}`,
    body: lines.join("\n"),
  };
}
