"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant";
import { audit } from "@/lib/audit";
import { appUrl, sendEmail } from "@/lib/email";
import { getWorkspaceReport } from "@/lib/reporting";
import { buildReportSummaryEmail } from "@/lib/report-summary";
import {
  academicTermBounds,
  parseAcademicTerms,
  resolveAcademicTerm,
} from "@/lib/terms";

function withMessage(path: string, key: string, value: string) {
  return `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`;
}

/**
 * Manual, admin-only report email. It deliberately sends only to the person
 * who requested it, and a short cooldown prevents accidental duplicate sends.
 */
export async function emailReportSummaryAction(formData: FormData) {
  const ctx = await requireTenant("ADMIN");
  const requestedCourse = String(formData.get("course") ?? "").trim() || null;
  const course = requestedCourse
    ? await db.course.findFirst({
        where: { id: requestedCourse, tenantId: ctx.tenant.id },
        select: { id: true, title: true },
      })
    : null;

  const terms = parseAcademicTerms(ctx.tenant.settings);
  const term = resolveAcademicTerm(terms, String(formData.get("term") ?? "").trim());
  const params = new URLSearchParams();
  if (course) params.set("course", course.id);
  if (term) params.set("term", term.id);
  const reportPath = `/dashboard/reporting${params.size ? `?${params.toString()}` : ""}`;

  if (requestedCourse && !course) {
    redirect(withMessage(reportPath, "error", "Course not found"));
  }

  const recent = await db.emailMessage.findFirst({
    where: {
      tenantId: ctx.tenant.id,
      to: ctx.user.email,
      kind: "REPORT",
      createdAt: { gte: new Date(Date.now() - 60_000) },
    },
    select: { id: true },
  });
  if (recent) {
    redirect(
      withMessage(
        reportPath,
        "error",
        "A report summary was sent recently. Try again in a minute."
      )
    );
  }

  const report = await getWorkspaceReport(
    ctx.tenant.id,
    course?.id ?? null,
    term ? academicTermBounds(term) : null
  );
  const summary = buildReportSummaryEmail(report, {
    tenantName: ctx.tenant.name,
    courseTitle: course?.title ?? null,
    term,
    reportUrl: appUrl(reportPath),
  });

  await sendEmail({
    to: ctx.user.email,
    subject: summary.subject,
    body: summary.body,
    tenantId: ctx.tenant.id,
    kind: "REPORT",
  });
  await audit({
    tenantId: ctx.tenant.id,
    actorId: ctx.user.id,
    action: "report.emailed",
    target: ctx.user.email,
    meta: { courseId: course?.id ?? null, termId: term?.id ?? null },
  });

  revalidatePath("/dashboard/reporting");
  revalidatePath("/dashboard/settings");
  redirect(withMessage(reportPath, "emailed", "1"));
}
