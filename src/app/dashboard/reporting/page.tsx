import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  Download,
  FileBarChart,
  GraduationCap,
  Mail,
  Users,
} from "lucide-react";
import { db } from "@/lib/db";
import { canAdmin, requireTenant } from "@/lib/tenant";
import { getTermSummaries, getWorkspaceReport } from "@/lib/reporting";
import { emailReportSummaryAction } from "@/lib/actions/reporting";
import { RISK_BANDS, RISK_META } from "@/lib/ai/format";
import {
  academicTermBounds,
  academicTermLabel,
  parseAcademicTerms,
  resolveAcademicTerm,
} from "@/lib/terms";
import { Badge, EmptyState, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { ChartExportButton } from "@/components/ChartExport";
import { SubmitButton } from "@/components/SubmitButton";
import {
  BarChart,
  ChartCard,
  HorizontalBarChart,
  ScoreDistributionChart,
  TrendChart,
} from "@/components/charts";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Reporting" };
export const dynamic = "force-dynamic";

type Segment = { label: string; value: number; color: string };

function SegmentedBar({ segments }: { segments: Segment[] }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  if (total === 0) {
    return <div className="h-2.5 rounded-full bg-slate-100" />;
  }
  return (
    <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100" title={`${total} records`}>
      {segments.map((segment) => (
        <span
          key={segment.label}
          className={segment.color}
          style={{ width: `${(segment.value / total) * 100}%` }}
          title={`${segment.label}: ${segment.value}`}
        />
      ))}
    </div>
  );
}

export default async function ReportingPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string; term?: string; error?: string; emailed?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireTenant("TEACHER");
  const admin = canAdmin(ctx.role);

  const courseOptions = await db.course.findMany({
    where: { tenantId: ctx.tenant.id },
    select: { id: true, title: true },
    orderBy: { title: "asc" },
  });
  const selectedCourse =
    sp.course && courseOptions.some((course) => course.id === sp.course) ? sp.course : null;
  const terms = parseAcademicTerms(ctx.tenant.settings);
  const selectedTerm = resolveAcademicTerm(terms, sp.term);
  const [report, termSummaries] = await Promise.all([
    getWorkspaceReport(
      ctx.tenant.id,
      selectedCourse,
      selectedTerm ? academicTermBounds(selectedTerm) : null
    ),
    getTermSummaries(ctx.tenant.id, selectedCourse, terms),
  ]);
  const trendTerms = termSummaries
    .slice()
    .sort((a, b) => a.start.localeCompare(b.start));
  const exportParams = new URLSearchParams();
  if (selectedCourse) exportParams.set("course", selectedCourse);
  if (selectedTerm) exportParams.set("term", selectedTerm.id);
  const exportQuery = exportParams.size ? `&${exportParams.toString()}` : "";
  const scopeLabel = [
    selectedCourse ? "course" : "workspace",
    selectedTerm ? selectedTerm.name.toLowerCase().replace(/\s+/g, "-") : null,
  ]
    .filter(Boolean)
    .join("-");
  const attemptScores = report.attemptRows
    .filter((attempt) => attempt.status !== "IN_PROGRESS")
    .map((attempt) => attempt.score);
  const scoreBins = [0, 40, 50, 60, 70, 85, 101];
  const scoreLabels = ["0–39", "40–49", "50–59", "60–69", "70–84", "85–100"];
  const scoreDistributionRows = scoreLabels.map((label, index) => {
    const lo = scoreBins[index] ?? 0;
    const hi = scoreBins[index + 1] ?? 101;
    const attempts = attemptScores.filter((score) => {
      const s = Math.max(0, Math.min(100, score));
      return index === scoreLabels.length - 1 ? s >= lo && s <= 100 : s >= lo && s < hi;
    }).length;
    return { score_band: label, attempts };
  });

  return (
    <div>
      <PageHeader
        eyebrow="People & insight"
        title="Reporting"
        subtitle={`A workspace-wide view of learning, attendance and outcomes${
          selectedTerm ? ` for ${selectedTerm.name} (${academicTermLabel(selectedTerm)})` : ""
        }. Generated ${formatDate(new Date(report.generatedAt), true)}.`}
        actions={
          <div className="flex flex-wrap gap-2">
            <a href={`/api/reporting/export?type=courses${exportQuery}`} className="btn-secondary btn-sm">
              <Download className="size-3.5" /> Courses CSV
            </a>
            <a href={`/api/reporting/export?type=learners${exportQuery}`} className="btn-secondary btn-sm">
              <Download className="size-3.5" /> Learners CSV
            </a>
            <a href={`/api/reporting/export?type=attempts${exportQuery}`} className="btn-secondary btn-sm">
              <Download className="size-3.5" /> Attempts CSV
            </a>
            {admin && (
              <form action={emailReportSummaryAction}>
                <input type="hidden" name="course" value={selectedCourse ?? ""} />
                <input type="hidden" name="term" value={selectedTerm?.id ?? ""} />
                <SubmitButton
                  variant="secondary"
                  className="btn-sm"
                  pendingText="Sending…"
                  confirm={`Email this report summary to ${ctx.user.email}?`}
                >
                  <Mail className="size-3.5" /> Email summary
                </SubmitButton>
              </form>
            )}
          </div>
        }
      />

      {sp.error && (
        <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {sp.error}
        </div>
      )}

      {sp.emailed && (
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          Report summary emailed to {ctx.user.email}. Check your inbox or the email outbox.
        </div>
      )}

      <div className="card mb-5 flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between">
        <form method="get" className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="report-course">
              Scope
            </label>
            <select
              id="report-course"
              name="course"
              defaultValue={selectedCourse ?? ""}
              className="select w-60 sm:w-72"
            >
              <option value="">Whole workspace</option>
              {courseOptions.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="report-term">
              Term <span className="font-normal normal-case text-slate-400">(optional)</span>
            </label>
            <select
              id="report-term"
              name="term"
              defaultValue={selectedTerm?.id ?? ""}
              className="select w-52 sm:w-60"
            >
              <option value="">All time</option>
              {terms.map((term) => (
                <option key={term.id} value={term.id}>
                  {term.name} · {academicTermLabel(term)}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-secondary btn-sm">
            Apply
          </button>
          {(selectedCourse || selectedTerm) && (
            <Link href="/dashboard/reporting" className="btn-ghost btn-sm">
              Clear
            </Link>
          )}
        </form>
        <p className="text-[11px] text-slate-400">
          {selectedTerm ? `${selectedTerm.name} · ` : ""}
          {report.courses} course{report.courses === 1 ? "" : "s"} · {report.assessments} assessments ·{" "}
          {report.attempts} attempts
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Learners in scope"
          value={report.learners}
          hint={`${report.courses} course${report.courses === 1 ? "" : "s"} available`}
          icon={<Users className="size-4" />}
        />
        <Stat
          label="Assessment pass rate"
          value={`${report.passRate}%`}
          hint={`${report.averageScore}% average score · ${report.scoredAttempts} scored`}
          icon={<ClipboardCheck className="size-4" />}
        />
        <Stat
          label="Attendance"
          value={`${report.attendanceRate}%`}
          hint={`${report.attendance.PRESENT} present · ${report.attendance.LATE} late · ${report.attendance.ABSENT} absent`}
          icon={<CalendarCheck className="size-4" />}
        />
        <Stat
          label="Lesson completion"
          value={`${report.lessonCompletion}%`}
          hint={`${report.averageOutlook}% average success outlook`}
          icon={<GraduationCap className="size-4" />}
        />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <section className="card p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <ClipboardCheck className="size-3.5" /> Assessment outcomes
            </h2>
            <ChartExportButton
              filename={`${scopeLabel}-assessment-outcomes`}
              rows={[
                { outcome: "Passed", attempts: report.passedAttempts },
                { outcome: "Below pass mark", attempts: Math.max(0, report.scoredAttempts - report.passedAttempts) },
                { outcome: "In progress", attempts: report.inProgress },
                { outcome: "Awaiting grading", attempts: report.pendingGrading },
              ]}
            />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">{report.passedAttempts} passed</p>
          <p className="mb-3 text-[11px] text-slate-400">
            {report.pendingGrading} awaiting grading · {report.inProgress} in progress
          </p>
          <SegmentedBar
            segments={[
              { label: "Passed", value: report.passedAttempts, color: "bg-emerald-500" },
              {
                label: "Below pass mark",
                value: Math.max(0, report.scoredAttempts - report.passedAttempts),
                color: "bg-rose-500",
              },
              { label: "In progress", value: report.inProgress, color: "bg-slate-300" },
            ]}
          />
          <div className="mt-3 flex flex-wrap gap-3 text-[10px] text-slate-500">
            <span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-emerald-500" /> Passed</span>
            <span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-rose-500" /> Below pass</span>
            <span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-slate-300" /> In progress</span>
          </div>
        </section>

        <section className="card p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <CalendarCheck className="size-3.5" /> Attendance mix
            </h2>
            <ChartExportButton
              filename={`${scopeLabel}-attendance-mix`}
              rows={[
                { status: "Present", records: report.attendance.PRESENT },
                { status: "Late", records: report.attendance.LATE },
                { status: "Absent", records: report.attendance.ABSENT },
                { status: "Excused", records: report.attendance.EXCUSED },
              ]}
            />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">{report.attendanceRate}%</p>
          <p className="mb-3 text-[11px] text-slate-400">Present or late, excluding excused absences</p>
          <SegmentedBar
            segments={[
              { label: "Present", value: report.attendance.PRESENT, color: "bg-emerald-500" },
              { label: "Late", value: report.attendance.LATE, color: "bg-amber-500" },
              { label: "Absent", value: report.attendance.ABSENT, color: "bg-rose-500" },
              { label: "Excused", value: report.attendance.EXCUSED, color: "bg-sky-500" },
            ]}
          />
          <div className="mt-3 flex flex-wrap gap-3 text-[10px] text-slate-500">
            <span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-emerald-500" /> Present</span>
            <span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-amber-500" /> Late</span>
            <span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-rose-500" /> Absent</span>
            <span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-sky-500" /> Excused</span>
          </div>
        </section>

        <section className="card p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <FileBarChart className="size-3.5" /> Success outlook
            </h2>
            <ChartExportButton
              filename={`${scopeLabel}-success-outlook`}
              rows={RISK_BANDS.map((band) => ({
                outlook_band: RISK_META[band].label,
                learners: report.riskBands[band],
              }))}
            />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">{report.averageOutlook}%</p>
          <p className="mb-3 text-[11px] text-slate-400">Explainable local estimate, no API key required</p>
          <SegmentedBar
            segments={RISK_BANDS.map((band) => ({
              label: RISK_META[band].label,
              value: report.riskBands[band],
              color: RISK_META[band].bar,
            }))}
          />
          <div className="mt-3 flex flex-wrap gap-3 text-[10px] text-slate-500">
            {RISK_BANDS.map((band) => (
              <span key={band} className="flex items-center gap-1.5">
                <i className={`size-2 rounded-full ${RISK_META[band].bar}`} /> {RISK_META[band].label}:{" "}
                {report.riskBands[band]}
              </span>
            ))}
          </div>
        </section>
      </div>

      <ChartCard
        className="mt-5"
        title="Term-over-term trend"
        subtitle="Average score, pass rate and attendance across configured academic terms"
        action={
          <ChartExportButton
            filename={`${scopeLabel}-term-trend`}
            rows={trendTerms.map((term) => ({
              term: term.name,
              start: term.start,
              end: term.end,
              learners: term.learners,
              attempts: term.attempts,
              average_score: term.averageScore,
              pass_rate: term.passRate,
              attendance_rate: term.attendanceRate,
            }))}
          />
        }
      >
        {termSummaries.length === 0 ? (
          <EmptyState
            title="No academic terms configured"
            description="Add terms under Settings → Workspace to chart performance over time."
          />
        ) : (
          <TrendChart
            labels={trendTerms.map((term) => term.name)}
            series={[
              {
                label: "Average score",
                color: "#4f46e5",
                values: trendTerms.map((term) => term.averageScore),
              },
              {
                label: "Pass rate",
                color: "#10b981",
                values: trendTerms.map((term) => term.passRate),
              },
              {
                label: "Attendance",
                color: "#f59e0b",
                values: trendTerms.map((term) => term.attendanceRate),
              },
            ]}
          />
        )}
      </ChartCard>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Course performance comparison"
          subtitle="Average score and pass rate by course"
          action={
            <ChartExportButton
              filename={`${scopeLabel}-course-performance-chart`}
              rows={report.courseRows.map((row) => ({
                course: row.title,
                average_score: row.averageScore,
                pass_rate: row.passRate,
                attendance_rate: row.attendanceRate,
                lesson_completion: row.lessonCompletion,
                learners: row.learners,
              }))}
            />
          }
        >
          <HorizontalBarChart
            data={report.courseRows.slice(0, 8).map((row) => ({
              label: row.title.length > 24 ? `${row.title.slice(0, 24)}…` : row.title,
              value: row.averageScore,
              secondary: row.passRate,
              color:
                row.averageScore >= 70 ? "bg-emerald-500" : row.averageScore >= 50 ? "bg-amber-500" : "bg-rose-500",
            }))}
            empty="No course data to chart yet."
          />
          <div className="mt-3 flex flex-wrap gap-3 text-[10px] text-slate-500">
            <span className="flex items-center gap-1.5"><i className="h-2 w-3 rounded-full bg-slate-400" /> Avg score</span>
            <span className="flex items-center gap-1.5"><i className="h-1.5 w-3 rounded-full bg-emerald-500" /> Pass rate</span>
          </div>
        </ChartCard>
        <ChartCard
          title="Attempt score distribution"
          subtitle="Spread of submitted and graded attempt scores"
          action={
            <ChartExportButton
              filename={`${scopeLabel}-attempt-score-distribution`}
              rows={scoreDistributionRows}
            />
          }
        >
          <ScoreDistributionChart
            scores={report.attemptRows
              .filter((attempt) => attempt.status !== "IN_PROGRESS")
              .map((attempt) => attempt.score)}
          />
        </ChartCard>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Attendance by course"
          subtitle="Attendance rate across courses in scope"
          action={
            <ChartExportButton
              filename={`${scopeLabel}-attendance-by-course`}
              rows={report.courseRows.map((row) => ({
                course: row.title,
                attendance_rate: row.attendanceRate,
                learners: row.learners,
              }))}
            />
          }
        >
          <BarChart
            data={report.courseRows.slice(0, 8).map((row) => ({
              label: row.title.length > 12 ? `${row.title.slice(0, 12)}…` : row.title,
              value: row.attendanceRate,
              color: row.attendanceRate >= 80 ? "bg-emerald-500" : row.attendanceRate >= 60 ? "bg-amber-500" : "bg-rose-500",
            }))}
            empty="No attendance data to chart yet."
          />
        </ChartCard>
        <ChartCard
          title="Learner success outlook bands"
          subtitle="Number of learners in each outlook band"
          action={
            <ChartExportButton
              filename={`${scopeLabel}-success-outlook-bands`}
              rows={RISK_BANDS.map((band) => ({
                outlook_band: RISK_META[band].label,
                learners: report.riskBands[band],
              }))}
            />
          }
        >
          <BarChart
            data={RISK_BANDS.map((band) => ({
              label: RISK_META[band].label,
              value: report.riskBands[band],
              color: RISK_META[band].bar,
            }))}
            max={Math.max(1, ...RISK_BANDS.map((band) => report.riskBands[band]))}
            valueSuffix=""
            empty="No learner outlook data yet."
          />
        </ChartCard>
      </div>

      <section className="card mt-5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <CalendarDays className="size-4 text-brand-500" /> Term performance
            </h2>
            <p className="text-[11px] text-slate-400">
              Side-by-side summaries for every configured academic term. Pick a term above to scope the
              whole report.
            </p>
          </div>
          <Badge tone="brand">{terms.length} terms</Badge>
        </div>
        {termSummaries.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="No academic terms configured"
              description="Add terms under Settings → Workspace to compare performance by term."
            />
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Term</th>
                  <th>Dates</th>
                  <th>Learners</th>
                  <th>Attempts</th>
                  <th>Avg score</th>
                  <th>Pass rate</th>
                  <th>Attendance</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {termSummaries.map((term) => {
                  const active = selectedTerm?.id === term.id;
                  return (
                    <tr key={term.id} className={active ? "bg-brand-50/50" : undefined}>
                      <td className="font-semibold text-slate-800">
                        {term.name}
                        {active && <span className="ml-2 text-[10px] font-bold uppercase text-brand-600">Selected</span>}
                      </td>
                      <td className="text-[11px] text-slate-500">
                        {formatDate(`${term.start}T12:00:00.000Z`)} –{" "}
                        {formatDate(`${term.end}T12:00:00.000Z`)}
                      </td>
                      <td>{term.learners}</td>
                      <td>{term.attempts}</td>
                      <td>{term.averageScore}%</td>
                      <td>
                        <Badge
                          tone={
                            term.scoredAttempts === 0
                              ? "slate"
                              : term.passRate >= 70
                                ? "green"
                                : term.passRate >= 50
                                  ? "amber"
                                  : "red"
                          }
                        >
                          {term.scoredAttempts === 0 ? "No data" : `${term.passRate}%`}
                        </Badge>
                      </td>
                      <td>{term.attendanceRate}%</td>
                      <td className="text-right">
                        <Link
                          href={`/dashboard/reporting?${new URLSearchParams({
                            ...(selectedCourse ? { course: selectedCourse } : {}),
                            ...(active ? {} : { term: term.id }),
                          }).toString()}`}
                          className="text-[11px] font-semibold text-brand-600 hover:text-brand-700"
                        >
                          {active ? "Clear term" : "View term"}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card mt-5 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <BookOpen className="size-4 text-brand-500" /> Course performance
            </h2>
            <p className="text-[11px] text-slate-400">Enrollment, assessment and completion metrics by course.</p>
          </div>
          <Badge tone="brand">{report.courseRows.length} courses</Badge>
        </div>
        {report.courseRows.length === 0 ? (
          <div className="p-5">
            <EmptyState title="No courses in this scope" description="Create a course or clear the course filter." />
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Learners</th>
                  <th>Assessments</th>
                  <th>Attempts</th>
                  <th>Avg score</th>
                  <th>Pass rate</th>
                  <th>Attendance</th>
                  <th>Lessons</th>
                </tr>
              </thead>
              <tbody>
                {report.courseRows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Link href={`/dashboard/courses/${row.id}`} className="font-semibold text-slate-800 hover:text-brand-600">
                        {row.title}
                      </Link>
                      <div className="mt-0.5"><StatusBadge status={row.status} /></div>
                    </td>
                    <td>{row.learners}</td>
                    <td>{row.assessments}</td>
                    <td>{row.attempts}</td>
                    <td>{row.averageScore}%</td>
                    <td>
                      <Badge tone={row.passRate >= 70 ? "green" : row.passRate >= 50 ? "amber" : "red"}>
                        {row.passRate}%
                      </Badge>
                    </td>
                    <td>{row.attendanceRate}%</td>
                    <td>{row.lessonCompletion}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card mt-5 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Users className="size-4 text-brand-500" /> Learner outcomes
            </h2>
            <p className="text-[11px] text-slate-400">Lowest success outlook first so support needs stand out.</p>
          </div>
          <Badge tone="brand">{report.learnerRows.length} learners</Badge>
        </div>
        {report.learnerRows.length === 0 ? (
          <div className="p-5">
            <EmptyState title="No learners yet" description="Learners appear here once they join this workspace." />
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Learner</th>
                  <th>Courses</th>
                  <th>Scored attempts</th>
                  <th>Avg score</th>
                  <th>Attendance</th>
                  <th>Lessons</th>
                  <th>Success outlook</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {report.learnerRows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Link
                        href={`/dashboard/students/${row.id}${
                          selectedTerm ? `?term=${selectedTerm.id}` : ""
                        }`}
                        className="font-semibold text-slate-800 hover:text-brand-600"
                      >
                        {row.name}
                      </Link>
                      <p className="text-[10px] text-slate-400">{row.email}</p>
                    </td>
                    <td>{row.courses}</td>
                    <td>{row.attempts}</td>
                    <td>{row.averageScore}%</td>
                    <td>{row.attendanceRate}%</td>
                    <td>{row.lessonCompletion}%</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-700">{row.successProbability}%</span>
                        <Badge tone={RISK_META[row.band].tone}>{RISK_META[row.band].label}</Badge>
                      </div>
                    </td>
                    <td>
                      <Link
                        href={`/dashboard/insights/${row.id}`}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 hover:text-brand-700"
                      >
                        Detail <ArrowUpRight className="size-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card mt-5 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ClipboardCheck className="size-4 text-brand-500" /> Recent assessment activity
          </h2>
          <span className="text-[11px] text-slate-400">Newest first</span>
        </div>
        {report.attemptRows.length === 0 ? (
          <p className="px-5 py-6 text-center text-xs text-slate-400">No attempts recorded yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {report.attemptRows.slice(0, 8).map((attempt) => (
              <li key={attempt.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-semibold text-slate-800">
                    {attempt.studentName} · {attempt.assessmentTitle}
                  </p>
                  <p className="truncate text-[10px] text-slate-400">
                    {attempt.courseTitle} · {attempt.studentEmail} · started{" "}
                    {attempt.startedAt ? formatDate(attempt.startedAt, true) : "—"}
                  </p>
                </div>
                <Badge tone={attempt.status === "GRADED" ? "green" : attempt.status === "SUBMITTED" ? "sky" : "slate"}>
                  {attempt.status.replace("_", " ").toLowerCase()}
                </Badge>
                <span className="w-12 text-right text-xs font-bold text-slate-700">{attempt.score}%</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
