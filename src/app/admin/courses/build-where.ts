import type { CourseLevel, Prisma, Visibility } from "@prisma/client";

/** Trang admin chỉ quản lý khoá không phải nháp (D-42). */
const BASE_VISIBILITIES: Visibility[] = ["PUBLIC", "PRIVATE"];

const csv = (v: string) =>
  v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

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
  const requested = csv(visibility);
  const allowed = requested.filter((v): v is Visibility =>
    (BASE_VISIBILITIES as string[]).includes(v),
  );
  // Không còn giá trị hợp lệ nào (rỗng hoặc toàn giá trị ngoài base) ⇒ quay về base.
  const visibilities = allowed.length > 0 ? allowed : BASE_VISIBILITIES;

  const levels = csv(level);
  const categoryIds = csv(category);
  const ownerIds = csv(owner);

  return {
    visibility: { in: visibilities },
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
    ...(levels.length ? { level: { in: levels as CourseLevel[] } } : {}),
    ...(categoryIds.length ? { categoryId: { in: categoryIds } } : {}),
    ...(ownerIds.length ? { ownerId: { in: ownerIds } } : {}),
  };
}
