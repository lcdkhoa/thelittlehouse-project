import "server-only";
import { toUsageKeys } from "@/lib/media-ref-keys";
import { prisma } from "@/lib/prisma";

/**
 * Ghi index tham chiếu media (spec 2026-08-08 §7, pha C). NƠI DUY NHẤT ghi
 * `media_body_refs` — mọi route lưu thân bài / quiz / ngân hàng câu hỏi đều đi
 * qua đây, nếu không hai đường ghi sẽ đẻ ra hai luật khác nhau.
 *
 * KHÔNG đụng doc/payload một byte nào (bất biến #2, spec §3): index là bảng RIÊNG.
 */

export type BodyRefAnchor =
  | { source: "BODY"; lessonId: string }
  | { source: "QUIZ"; lessonId: string }
  | { source: "BANK"; bankQuestionId: string };

/**
 * Kiểu TRẢ VỀ phải giữ nguyên `source` (không được nới thành `Record<string,
 * string>`): `createMany` bên dưới spread chính giá trị này, và Prisma đòi
 * `source` là cột NOT NULL.
 */
type AnchorWhere =
  { lessonId: string; source: "BODY" | "QUIZ" } | { bankQuestionId: string; source: "BANK" };

/**
 * `source` là bắt buộc trong `where`: thân bài và quiz của CÙNG một bài học đều
 * neo vào `lessonId`, nên xoá theo mỗi `lessonId` sẽ cuốn luôn ref của nguồn kia.
 */
function anchorWhere(anchor: BodyRefAnchor): AnchorWhere {
  return anchor.source === "BANK"
    ? { bankQuestionId: anchor.bankQuestionId, source: "BANK" }
    : { lessonId: anchor.lessonId, source: anchor.source };
}

/**
 * Đồng bộ index cho một anchor. Trả `true` khi có ghi.
 *
 * Hai chốt bắt buộc (spec §7):
 *  1. **No-op khi tập khoá KHÔNG đổi** — autosave có thể đặt xuống 3 giây
 *     (`autosave-pref.ts`), nếu không thì cứ 3s lại xoá-và-tạo cả tập ref.
 *  2. **deleteMany + createMany trong MỘT transaction** — hai lượt autosave chồng
 *     nhau không được để lại trạng thái lai (đã xoá, chưa tạo).
 */
export async function syncBodyMediaRefs(
  anchor: BodyRefAnchor,
  urls: (string | null | undefined)[],
): Promise<boolean> {
  const keys = toUsageKeys(urls); // đã chuẩn hoá + khử trùng + sắp xếp
  const where = anchorWhere(anchor);

  const existing = await prisma.mediaBodyRef.findMany({ where, select: { usageKey: true } });
  const before = [...new Set(existing.map((r) => r.usageKey))].sort();
  if (before.length === keys.length && before.every((k, i) => k === keys[i])) return false;

  // Late binding chiều xuôi: nối sẵn `assetId` cho khoá đã có row MediaAsset. Khoá
  // chưa có (ảnh Cloudinary cũ chưa backfill, URL dán tay) vẫn được ghi với
  // `assetId = null`, và `createMediaAsset` nối sau — thiếu vế đó chính là bẫy
  // "index rỗng ⇒ báo Chưa dùng".
  const assets = keys.length
    ? await prisma.mediaAsset.findMany({
        where: { usageKey: { in: keys } },
        select: { id: true, usageKey: true },
      })
    : [];
  const assetByKey = new Map<string, string>();
  for (const a of assets) if (a.usageKey) assetByKey.set(a.usageKey, a.id);

  await prisma.$transaction([
    prisma.mediaBodyRef.deleteMany({ where }),
    // `createMany({ data: [] })` là câu SQL vô nghĩa — bỏ hẳn nhánh đó.
    ...(keys.length
      ? [
          prisma.mediaBodyRef.createMany({
            data: keys.map((usageKey) => ({
              ...where,
              usageKey,
              assetId: assetByKey.get(usageKey) ?? null,
            })),
          }),
        ]
      : []),
  ]);
  return true;
}
