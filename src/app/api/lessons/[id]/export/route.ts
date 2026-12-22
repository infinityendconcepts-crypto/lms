import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { getSession, TENANT_COOKIE } from "@/lib/auth";
import { atLeast } from "@/lib/tenant";
import { buildLessonExport } from "@/lib/lesson-export";
import { parsePrerequisiteIds } from "@/lib/lesson-access";
import { slugify } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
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

  const lesson = await db.lesson.findFirst({
    where: { id, course: { tenantId } },
    include: {
      course: {
        select: {
          title: true,
          tenant: { select: { name: true } },
          lessons: { select: { id: true, title: true } },
          codePads: {
            orderBy: { order: "asc" },
            select: {
              id: true,
              title: true,
              language: true,
              prompt: true,
              starterCode: true,
              solution: true,
              published: true,
            },
          },
        },
      },
      stage: { select: { title: true } },
      attachments: {
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, mimeType: true, size: true, kind: true },
      },
    },
  });
  if (!lesson) return new Response("Not found", { status: 404 });

  const prereqIds = new Set(parsePrerequisiteIds(lesson.prerequisiteIds));
  const prerequisites = lesson.course.lessons.filter((item) => prereqIds.has(item.id));
  const payload = buildLessonExport({
    lesson,
    courseTitle: lesson.course.title,
    tenantName: lesson.course.tenant.name,
    stageTitle: lesson.stage?.title ?? null,
    prerequisites,
    codePads: lesson.course.codePads,
    attachments: lesson.attachments,
  });

  const name = `${slugify(lesson.title) || "lesson"}-lesson-export.json`;
  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
