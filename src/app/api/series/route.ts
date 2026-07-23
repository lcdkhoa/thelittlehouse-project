import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth, requirePermission } from "@/lib/auth";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { seriesCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Server-side slug from the series title (Vietnamese-safe, mirrors the course
// slugify in CreateCourseButton). Collisions get a numeric suffix.
const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/gi, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

// ─── GET /api/series ──────────────────────────────────────────────────────────
// The caller's own series (chuyên đề, D-147) for the CourseEditor picker.
// Owner-scoped for every role — assigning someone else's series is unsupported.
async function GET$route(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const series = await getTenantDb().courseSeries.findMany({
      where: { ownerId: user.id },
      select: {
        id: true,
        slug: true,
        title: true,
        excerpt: true,
        _count: { select: { courses: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    return jsonOk(series);
  } catch (error) {
    return handleApiError(error, "GET /api/series");
  }
}

// ─── POST /api/series ─────────────────────────────────────────────────────────
// Create a series owned by the caller (teacher/admin). Courses are attached
// separately via PATCH /api/courses/[id] (owner-only there).
async function POST$route(req: NextRequest) {
  try {
    const ctx = await requirePermission(req, "create", "series");
    const data = seriesCreateSchema.parse(await req.json());

    const base = slugify(data.title) || "series";
    for (let attempt = 0; ; attempt++) {
      const slug = attempt === 0 ? base : `${base}-${attempt + 1}`;
      try {
        const created = await getTenantDb().courseSeries.create({
          data: { slug, title: data.title, excerpt: data.excerpt, ownerId: ctx.user!.id },
          select: { id: true, slug: true, title: true, excerpt: true },
        });
        return jsonOk(created);
      } catch (err) {
        // P2002 = slug taken; retry with a suffix (bounded to avoid looping).
        const taken =
          typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002";
        if (!taken || attempt >= 20) throw err;
      }
    }
  } catch (error) {
    return handleApiError(error, "POST /api/series");
  }
}

export const GET = withTenant(GET$route);
export const POST = withTenant(POST$route);
