import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { countUsage } from "@/lib/media-usage";
import { bunnyHlsUrl, bunnySignedThumbUrl } from "@/utils/bunny-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 24;

// GET /api/media/assets — the multimedia manager's list. Teachers see only their
// own assets; admin sees everything (D-196). Usage is computed live (spec §3/§6).
async function GET$route(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");

    const sp = req.nextUrl.searchParams;
    const kind = sp.get("kind");
    const courseId = sp.get("courseId");
    const q = sp.get("q")?.trim();
    const status = sp.get("status");
    const unusedOnly = sp.get("unusedOnly") === "1";
    const page = Math.max(1, Number(sp.get("page") ?? "1") || 1);

    const where: Record<string, unknown> = {};
    if (user.role !== "admin") where.ownerId = user.id;
    if (kind) where.kind = kind;
    if (courseId) where.courseId = courseId;
    if (status) where.status = status;
    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
      ];
    }

    const [rows, total, storageAgg] = await Promise.all([
      getTenantDb().mediaAsset.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          kind: true,
          provider: true,
          status: true,
          bunnyVideoId: true,
          url: true,
          name: true,
          description: true,
          sizeBytes: true,
          durationSec: true,
          width: true,
          height: true,
          ownerId: true,
          courseId: true,
          updatedAt: true,
          createdAt: true,
        },
      }),
      getTenantDb().mediaAsset.count({ where }),
      getTenantDb().mediaAsset.aggregate({
        where: user.role === "admin" ? {} : { ownerId: user.id, status: { not: "FAILED" } },
        _sum: { sizeBytes: true },
      }),
    ]);

    const usage = await countUsage(
      rows.map((r) => ({ id: r.id, kind: r.kind, bunnyVideoId: r.bunnyVideoId, url: r.url })),
    );

    let assets = rows.map((r) => ({
      ...r,
      // A Bunny video stores no url (derived from the id at request time, spec §4).
      // Surface the playable HLS url so the reuse picker + preview have a source.
      url: r.kind === "VIDEO" && r.bunnyVideoId ? bunnyHlsUrl(r.bunnyVideoId) : r.url,
      updatedAt: r.updatedAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
      thumbnailUrl:
        r.kind === "VIDEO" && r.bunnyVideoId ? bunnySignedThumbUrl(r.bunnyVideoId) : null,
      // null = unknown (image); a number = the live count.
      usedCount: r.kind === "IMAGE" ? null : (usage.get(r.id) ?? 0),
    }));

    // "Unused only" filters after usage is computed, which shrinks the page —
    // acceptable for phase 1 (images, whose usage is unknown, are excluded).
    if (unusedOnly) assets = assets.filter((a) => a.usedCount === 0);

    return jsonOk({
      assets,
      total,
      page,
      pageSize: PAGE_SIZE,
      usedBytes: storageAgg._sum.sizeBytes ?? 0,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/media/assets");
  }
}

export const GET = withTenant(GET$route);
