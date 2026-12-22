import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { getSession, TENANT_COOKIE } from "@/lib/auth";
import { atLeast } from "@/lib/tenant";
import { getWorkspaceReport } from "@/lib/reporting";
import { reportTermMetadata } from "@/lib/report-summary";
import {
  academicTermBounds,
  parseAcademicTerms,
  resolveAcademicTerm,
} from "@/lib/terms";
import { toCsv } from "@/lib/utils";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return new Response("Sign in required", { status: 401 });

  const jar = await cookies();
  const tenantId = jar.get(TENANT_COOKIE)?.value;
  if (!tenantId) return new Response("No workspace", { status: 400 });

  const membership = await db.membership.findUnique({
    where: { tenantId_userId: { tenantId, userId: session.user.id } },
  });
  if (!membership || !atLeast(membership.role, "TEACHER")) {
    return new Response("Forbidden", { status: 403 });
  }

  const url = new URL(request.url);
  const type = url.searchParams.get("type") ?? "courses";
  const requestedCourse = url.searchParams.get("course");
  const [course, tenant] = await Promise.all([
    requestedCourse
      ? db.course
          .findFirst({ where: { id: requestedCourse, tenantId }, select: { id: true } })
          .then((match) => (match ? requestedCourse : null))
      : Promise.resolve(null),
    db.tenant.findUnique({ where: { id: tenantId }, select: { settings: true } }),
  ]);
  const terms = parseAcademicTerms(tenant?.settings);
  const term = resolveAcademicTerm(terms, url.searchParams.get("term"));

  const report = await getWorkspaceReport(
    tenantId,
    course,
    term ? academicTermBounds(term) : null
  );
  const scope = [term ? term.name.toLowerCase().replace(/\s+/g, "-") : null, course ? "course" : "workspace"]
    .filter(Boolean)
    .join("-");
  // Preserve the existing all-time CSV shape; add term metadata columns only
  // when the export is actually scoped to a term.
  const termMeta = reportTermMetadata(term);
  const termHeaders = term ? ["Term", "Term start", "Term end"] : [];
  const termValues = term ? [termMeta.name, termMeta.start, termMeta.end] : [];
  let rows: (string | number | null | undefined)[][];

  if (type === "courses") {
    rows = [
      ["Course", "Status", "Learners", "Assessments", "Attempts", "Average score (%)", "Pass rate (%)", "Attendance (%)", "Lesson completion (%)", ...termHeaders],
      ...report.courseRows.map((row) => [
        row.title,
        row.status,
        row.learners,
        row.assessments,
        row.attempts,
        row.averageScore,
        row.passRate,
        row.attendanceRate,
        row.lessonCompletion,
        ...termValues,
      ]),
    ];
  } else if (type === "learners") {
    rows = [
      ["Learner", "Email", "Courses", "Scored attempts", "Average score (%)", "Attendance (%)", "Lesson completion (%)", "Success outlook (%)", "Risk band", ...termHeaders],
      ...report.learnerRows.map((row) => [
        row.name,
        row.email,
        row.courses,
        row.attempts,
        row.averageScore,
        row.attendanceRate,
        row.lessonCompletion,
        row.successProbability,
        row.band,
        ...termValues,
      ]),
    ];
  } else if (type === "attempts") {
    rows = [
      ["Attempt ID", "Learner", "Email", "Course", "Assessment", "Status", "Score (%)", "Started", "Submitted", ...termHeaders],
      ...report.attemptRows.map((row) => [
        row.id,
        row.studentName,
        row.studentEmail,
        row.courseTitle,
        row.assessmentTitle,
        row.status,
        row.score,
        row.startedAt,
        row.submittedAt,
        ...termValues,
      ]),
    ];
  } else {
    return new Response("Unknown report type", { status: 400 });
  }

  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nkanyezi-report-${type}-${scope}-${new Date()
        .toISOString()
        .slice(0, 10)}.csv"`,
    },
  });
}
