import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { usedBytesForOwner } from "@/lib/media-storage";
import { daysLeftBeforePurge, trashedBytesForOwner } from "@/lib/media-trash";
import { bodyIndexComplete, countUsage, usedMediaKeys } from "@/lib/media-usage";
import { bunnyHlsUrl, bunnySignedThumbUrl } from "@/utils/bunny-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 24;

const csv = (values: string[]) =>
  values
    .flatMap((v) => v.split(","))
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Mốc ngày từ query param, theo quyết định spec §6.2: giá trị lạ bị **bỏ qua**,
 * không throw. `new Date("nonsense")` là Invalid Date, và Prisma ném
 * `PrismaClientValidationError` cho nó ⇒ `handleApiError` trả 500 generic. Một
 * link cũ hoặc URL gõ tay không được làm sập cả danh sách.
 */
const dateParam = (raw: string | null): Date | undefined => {
  if (!raw) return undefined;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

// GET /api/media/assets — the multimedia manager's list. Teachers see only their
// own assets; admin sees everything (D-196). Usage is computed live (spec §3/§6).
// Facet courses are computed on auth scope BEFORE user filters (§5.11) so picking
// one course does not shrink the option list.
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");

    const sp = req.nextUrl.searchParams;
    const kinds = csv(sp.getAll("kind"));
    const courseIds = csv(sp.getAll("courseId"));
    const q = sp.get("q")?.trim();
    const status = sp.get("status");
    const unusedOnly = sp.get("unusedOnly") === "1";
    const trashed = sp.get("trashed") === "1";
    const from = dateParam(sp.get("from"));
    const to = dateParam(sp.get("to"));
    const page = Math.max(1, Number(sp.get("page") ?? "1") || 1);

    // Auth scope — used for BOTH the main query and the course facet.
    const scope: Record<string, unknown> = {};
    if (user.role !== "admin") scope.ownerId = user.id;

    // Trục thùng rác luôn được nêu tường minh: thiếu nó thì danh sách chính trộn cả
    // file đã xoá và giáo viên không hiểu vì sao "xoá rồi vẫn còn".
    const where: Record<string, unknown> = {
      ...scope,
      deletedAt: trashed ? { not: null } : null,
    };
    // `.length` required — `{ in: [] }` matches 0 rows, not "no filter".
    if (kinds.length) where.kind = { in: kinds };
    if (courseIds.length) where.courseId = { in: courseIds };
    if (status) where.status = status;
    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: from } : {}),
        ...(to ? { lte: to } : {}),
      };
    }
    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
      ];
    }

    // "Chưa dùng" lọc NGAY TRONG TRUY VẤN, không lọc lại sau khi đã cắt trang:
    // lọc sau thì trang 1 hụt dòng và `total` (dùng chung `where`) đếm cả dòng
    // vừa bị loại ⇒ thanh phân trang chỉ tới những trang trắng. Đi qua `AND` chứ
    // không phải `OR` vì `q` đã chiếm `where.OR`.
    //
    // PHA C: cầu chì TRƯỚC, lọc SAU. Còn bài học `bodyIndexedAt = null` (hoặc câu
    // hỏi ngân hàng `indexedAt = null`) trong phạm vi này ⇒ chưa ai chứng minh
    // được "chưa dùng", nên trả 0 dòng KÈM `indexIncomplete` để UI nói ra lý do,
    // thay vì một danh sách sai hoặc một câu "không có tệp nào khớp" im lặng.
    //
    // Áp cho CẢ BA loại: URL audio/video dán vào khối `videoEmbed` cũng nằm trong
    // thân bài, nên khai "đã soi hết" cho chúng khi chưa index cũng là nói dối.
    let indexIncomplete = false;
    if (unusedOnly) {
      const scopeOwnerId = user.role === "admin" ? null : user.id;
      indexIncomplete = !(await bodyIndexComplete(scopeOwnerId));
      if (indexIncomplete) {
        where.AND = [{ kind: { in: [] } }];
      } else {
        const wantVideo = !kinds.length || kinds.includes("VIDEO");
        const wantAudio = !kinds.length || kinds.includes("AUDIO");
        const wantImage = !kinds.length || kinds.includes("IMAGE");
        const used = await usedMediaKeys({
          video: wantVideo,
          audio: wantAudio,
          image: wantImage,
        });
        const branches: Record<string, unknown>[] = [];
        // `bodyRefs: { none: {} }` là 0 tham số và đi qua index `assetId` — đây
        // chính là lý do pha C chọn bảng ref thay vì một cột mảng khoá trên Lesson.
        //
        // `notIn: []` là câu SQL vô nghĩa; và một cột NULL thì `NOT IN` trả NULL
        // ⇒ phải nêu nhánh `null` ra, nếu không tệp chưa có khoá (video chưa lên
        // Bunny) sẽ biến mất dù nó đúng là chưa dùng.
        if (wantVideo) {
          branches.push(
            used.videoIds.length
              ? {
                  kind: "VIDEO",
                  bodyRefs: { none: {} },
                  OR: [{ bunnyVideoId: null }, { bunnyVideoId: { notIn: used.videoIds } }],
                }
              : { kind: "VIDEO", bodyRefs: { none: {} } },
          );
        }
        if (wantAudio) {
          branches.push(
            used.audioUrls.length
              ? {
                  kind: "AUDIO",
                  bodyRefs: { none: {} },
                  OR: [{ url: null }, { url: { notIn: used.audioUrls } }],
                }
              : { kind: "AUDIO", bodyRefs: { none: {} } },
          );
        }
        if (wantImage) {
          branches.push(
            used.imageUrls.length
              ? {
                  kind: "IMAGE",
                  bodyRefs: { none: {} },
                  OR: [{ url: null }, { url: { notIn: used.imageUrls } }],
                }
              : { kind: "IMAGE", bodyRefs: { none: {} } },
          );
        }
        where.AND = [branches.length ? { OR: branches } : { kind: { in: [] } }];
      }
    }

    const [rows, total, facetRows] = await Promise.all([
      prisma.mediaAsset.findMany({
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
          deletedAt: true,
          updatedAt: true,
          createdAt: true,
        },
      }),
      prisma.mediaAsset.count({ where }),
      // Facet on scope only — never on where — so filters do not shrink options.
      prisma.mediaAsset.findMany({
        where: scope,
        distinct: ["courseId"],
        select: { courseId: true, course: { select: { id: true, title: true } } },
      }),
    ]);

    // MỘT nguồn sự thật với cổng chặn upload (`assertStorageWithin`): route này
    // từng tự `aggregate` trên `mediaAsset` nên bỏ sót `LessonAttachment` và hiện
    // số NHỎ HƠN số mà cổng chặn dùng — giáo viên thấy "còn chỗ" rồi bị chặn.
    const [usedBytes, trashedBytes, trashedCount] = await Promise.all([
      user.role === "admin" ? Promise.resolve(0) : usedBytesForOwner(user.id),
      user.role === "admin" ? Promise.resolve(0) : trashedBytesForOwner(user.id),
      prisma.mediaAsset.count({
        where: {
          ...scope,
          deletedAt: { not: null },
        },
      }),
    ]);

    const usage = await countUsage(
      rows.map((r) => ({ id: r.id, kind: r.kind, bunnyVideoId: r.bunnyVideoId, url: r.url })),
      // Cầu chì phải cùng phạm vi với danh sách: admin nhìn toàn hệ thống nên cầu
      // chì cũng toàn hệ thống, giáo viên chỉ tính trên khoá học của chính mình.
      { ownerId: user.role === "admin" ? null : user.id },
    );

    const assets = rows.map((r) => {
      /* v8 ignore next -- `countUsage` đặt entry cho MỌI asset truyền vào; nhánh
         dự phòng chỉ để khỏi phải dùng non-null assertion. Fail-closed:
         `complete: false` ⇒ nhãn "Không xác định", không bao giờ "Chưa dùng". */
      const u = usage.get(r.id) ?? { count: 0, complete: false };
      return {
        ...r,
        // A Bunny video stores no url (derived from the id at request time, spec §4).
        // Surface the playable HLS url so the reuse picker + preview have a source.
        url: r.kind === "VIDEO" && r.bunnyVideoId ? bunnyHlsUrl(r.bunnyVideoId) : r.url,
        updatedAt: r.updatedAt.toISOString(),
        createdAt: r.createdAt.toISOString(),
        thumbnailUrl:
          r.kind === "VIDEO" && r.bunnyVideoId ? bunnySignedThumbUrl(r.bunnyVideoId) : null,
        // Hai trường ĐI CÙNG NHAU (bất biến #5): đếm được bao nhiêu, và đã soi hết
        // mọi nơi chưa. Ảnh ở pha B luôn `usageComplete: false` — thân bài học là
        // block JSON trên R2 mà SQL không đọc được. Client quyết định nhãn từ CẶP
        // này, nên đừng bao giờ gửi một trong hai mà thiếu cái kia.
        usedCount: u.count,
        usageComplete: u.complete,
        // Số ngày còn lại trước khi purge — tính ở SERVER để client không nhân đôi
        // hằng số 7 ngày (`media-trash.ts` là server-only).
        daysLeft: r.deletedAt ? daysLeftBeforePurge(r.deletedAt) : null,
      };
    });

    return jsonOk({
      assets,
      total,
      page,
      pageSize: PAGE_SIZE,
      usedBytes,
      trashedBytes,
      trashedCount,
      // Cầu chì còn mở ⇒ bộ lọc "chưa dùng" cố ý trả 0 dòng. UI PHẢI nói ra lý
      // do: 0 dòng im lặng đọc thành "không có tệp nào khớp", cũng là nói dối.
      indexIncomplete,
      facets: {
        courses: facetRows
          .filter((r) => r.course)
          .map((r) => ({ id: r.course!.id, title: r.course!.title })),
      },
    });
  } catch (error) {
    return handleApiError(error, "GET /api/media/assets", req);
  }
}
