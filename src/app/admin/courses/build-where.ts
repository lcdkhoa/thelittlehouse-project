import type { Prisma, Visibility } from "@prisma/client";
import { COURSE_LEVELS, csvEnum, csvString } from "@/lib/validation";

/**
 * Trang admin chỉ quản lý khoá không phải nháp (D-42). Export để `page.tsx` dùng
 * CÙNG một tập khi nạp options "Chủ sở hữu" — chép tay lại là mở đường cho drift
 * nếu D-42 bị đảo.
 */
export const BASE_VISIBILITIES = ["PUBLIC", "PRIVATE"] as const satisfies readonly Visibility[];

/**
 * Đọc param theo quyết định spec §6.2 — giá trị lạ bị **lọc bỏ**, không throw,
 * và hết giá trị hợp lệ thì `undefined` (không phải `[]`).
 *
 * `visibility` đối chiếu thẳng với BASE, nên nó vừa thi hành D-42 vừa chặn giá
 * trị lạ trong một bước. `level` là enum Prisma và **phải** được lọc: Prisma ném
 * `PrismaClientValidationError` ngay ở client cho giá trị ngoài enum, mà đây là
 * server component nên không ai bắt — `?level=xyz` sẽ làm cả trang thành 500.
 */
const visibilityParam = csvEnum(BASE_VISIBILITIES);
const levelParam = csvEnum(COURSE_LEVELS);
const idParam = csvString();

/**
 * Dựng `where` cho danh sách khoá học admin từ URL param.
 *
 * `visibility` LUÔN giao với base scope PUBLIC+PRIVATE — không bao giờ bỏ ràng
 * buộc D-42, và không bao giờ sinh `{ in: [] }` khi URL nhồi giá trị ngoài scope
 * (vd. `?visibility=DRAFT`). Các nhóm còn lại: mảng rỗng ⇒ bỏ hẳn khoá.
 */
export function buildCoursesWhere({
  q,
  visibility,
  level,
  category,
  owner,
}: {
  q: string;
  visibility: string;
  level: string;
  category: string;
  owner: string;
}): Prisma.CourseWhereInput {
  // Không còn giá trị hợp lệ nào (rỗng hoặc toàn giá trị ngoài base) ⇒ quay về base.
  const visibilities = visibilityParam.parse(visibility) ?? BASE_VISIBILITIES;

  const levels = levelParam.parse(level);
  const categoryIds = idParam.parse(category);
  const ownerIds = idParam.parse(owner);

  return {
    visibility: { in: [...visibilities] },
    // OR của ô tìm không đụng visibility/level/… nên đặt thẳng an toàn; nếu sau
    // này thêm điều kiện cũng dùng OR thì phải gộp qua AND như users/build-where.
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { slug: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
    // `.length` bắt buộc — `{ in: [] }` khớp 0 dòng chứ không phải "bỏ lọc".
    ...(levels?.length ? { level: { in: levels } } : {}),
    ...(categoryIds?.length ? { categoryId: { in: categoryIds } } : {}),
    ...(ownerIds?.length ? { ownerId: { in: ownerIds } } : {}),
  };
}
