import type { Prisma } from "@prisma/client";
import { COURSE_LEVELS, VISIBILITY, csvEnum, csvString } from "@/lib/validation";

/**
 * Đọc param enum theo đúng quyết định spec §6.2: giá trị lạ bị **lọc bỏ**, không
 * throw; không còn giá trị hợp lệ nào ⇒ `undefined` (không phải `[]`).
 *
 * Bắt buộc phải lọc, không được cast trần: `Course.visibility`/`Course.level` là
 * enum Prisma, và Prisma ném `PrismaClientValidationError` NGAY Ở CLIENT cho một
 * giá trị ngoài enum. Ở route API thì `handleApiError` biến nó thành 500; ở
 * server component (trang này) thì không có ai bắt, nên `?level=xyz` làm cả trang
 * thành 500 — tệ hơn đúng cái 400 mà §6.2 đã loại bỏ.
 */
const visibilityParam = csvEnum(VISIBILITY);
const levelParam = csvEnum(COURSE_LEVELS);
const idParam = csvString();

/**
 * Dựng `where` cho danh sách khoá của giáo viên trên `/teach/courses`.
 *
 * `ownerScope` (khoá mình sở hữu / co-teach ACCEPTED, hoặc `{}` với admin) LUÔN
 * được gộp qua `AND` với điều kiện tìm/lọc. Đặt `OR` tìm kiếm cùng cấp với
 * `OR` của ownerScope sẽ đè mất ràng buộc quyền — học viên/giáo viên khác có
 * thể lộ khoá khi gõ ô tìm (bug cũ khi trang còn form GET thuần).
 */
export function buildTeachCoursesWhere({
  ownerScope,
  q,
  visibility,
  level,
  category,
}: {
  ownerScope: Prisma.CourseWhereInput;
  q: string;
  visibility: string;
  level: string;
  category: string;
}): Prisma.CourseWhereInput {
  const visibilities = visibilityParam.parse(visibility);
  const levels = levelParam.parse(level);
  const categoryIds = idParam.parse(category);

  const parts: Prisma.CourseWhereInput[] = [];
  if (Object.keys(ownerScope).length > 0) parts.push(ownerScope);
  if (q) {
    parts.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { slug: { contains: q, mode: "insensitive" } },
      ],
    });
  }
  // `.length` bắt buộc — `{ in: [] }` khớp 0 dòng chứ không phải "bỏ lọc".
  if (visibilities?.length) parts.push({ visibility: { in: visibilities } });
  if (levels?.length) parts.push({ level: { in: levels } });
  if (categoryIds?.length) parts.push({ categoryId: { in: categoryIds } });

  if (parts.length === 0) return {};
  if (parts.length === 1) return parts[0]!;
  return { AND: parts };
}
