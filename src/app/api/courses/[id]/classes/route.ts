import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { createManagedClass } from "@/lib/class-lifecycle";
import { listClasses } from "@/lib/class-roster";
import { prisma } from "@/lib/prisma";
import { classCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/classes ────────────────────────────────────────────
// Danh sách lớp của một khóa (đã sort: MANAGED ACTIVE → MANAGED ENDED mới nhất
// trước → OPEN). Dữ liệu quản lý ⇒ gác như một phép GHI, không phải "read" —
// `requirePermission` cho `read` là công khai.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true },
    });
    if (!course) return jsonError(404, "Course not found");

    await requirePermission(req, "update", "class", { courseId });
    return jsonOk(await listClasses(courseId));
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/classes", req);
  }
}

// ─── POST /api/courses/[id]/classes ───────────────────────────────────────────
// Tạo lớp MANAGED. Tối đa 1 lớp MANAGED đang ACTIVE mỗi khóa ở pha 2 (409 nếu
// vượt). Chủ khóa + trợ giảng ACCEPTED + admin (§5.8) — `{ courseId }` là
// team-aware, không `requireOwner`.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true },
    });
    if (!course) return jsonError(404, "Course not found");

    const ctx = await requirePermission(req, "create", "class", { courseId });
    const body = classCreateSchema.parse(await req.json());

    const created = await createManagedClass({
      courseId,
      title: body.title,
      note: body.note ?? null,
      startsAt: body.startsAt ?? null,
      endsAt: body.endsAt ?? null,
      anchor: body.anchor,
      createdById: ctx.user?.id as string,
    });
    return jsonOk(created, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/classes", req);
  }
}
