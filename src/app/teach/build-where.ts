import type { CourseLevel, Prisma, Visibility } from "@prisma/client";

const csv = (v: string) =>
  v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Dựng `where` cho danh sách khoá của giáo viên trên `/teach`.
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
  const visibilities = csv(visibility);
  const levels = csv(level);
  const categoryIds = csv(category);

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
  if (visibilities.length) parts.push({ visibility: { in: visibilities as Visibility[] } });
  if (levels.length) parts.push({ level: { in: levels as CourseLevel[] } });
  if (categoryIds.length) parts.push({ categoryId: { in: categoryIds } });

  if (parts.length === 0) return {};
  if (parts.length === 1) return parts[0]!;
  return { AND: parts };
}
