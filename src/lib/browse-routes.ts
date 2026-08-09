import { COURSE_LEVELS } from "./validation";

/**
 * Cách hình thành và đọc URL duyệt catalog — MỘT chỗ duy nhất, dùng chung cho
 * client (mega-menu) lẫn server (route + chuyển hướng tương thích ngược).
 *
 * Hai trục TÁCH RIÊNG, đúng như schema nói: môn (`Category`) và cấp học
 * (`CourseLevel`) đi hai không gian URL khác nhau, không trộn vào một tham số.
 */

export type CourseLevel = (typeof COURSE_LEVELS)[number];

/** `TIEU_HOC` → `tieu-hoc`. Enum là hằng số biên dịch nên không cần chuẩn hoá gì thêm. */
export function levelToSlug(level: CourseLevel): string {
  return level.toLowerCase().replace(/_/g, "-");
}

/**
 * Nghịch đảo của `levelToSlug`. CHẶT: chỉ nhận đúng dạng slug, không nhận enum
 * thô — một tài nguyên chỉ nên có một URL, `/courses/level/TIEU_HOC` và
 * `/courses/level/tieu-hoc` cùng sống là mời trùng lặp.
 */
export function slugToLevel(slug: string): CourseLevel | null {
  return COURSE_LEVELS.find((level) => levelToSlug(level) === slug) ?? null;
}

export function categoryBrowseHref(slug: string): string {
  return `/courses/category/${slug}`;
}

export function levelBrowseHref(level: CourseLevel): string {
  return `/courses/level/${levelToSlug(level)}`;
}

/**
 * `/courses?category=…` / `?level=…` là hình dạng cũ, có trước khi môn và cấp
 * học có trang riêng. Trả về đích cần `redirect()`, hoặc `null` nếu không có gì
 * phải chuyển.
 *
 * Hai điểm dễ sai:
 * - `"all"` là giá trị "bỏ lọc" của hàng chip cũ, KHÔNG phải một bộ lọc. Nó không
 *   dẫn đi đâu — và ở trục này không được che mất trục kia.
 * - Cấp học không hợp lệ trả `null` chứ không 404: người đến từ một liên kết cũ
 *   ở lại `/courses` thì vẫn dùng được, còn 404 là ngõ cụt.
 *
 * Nhận CẢ enum thô (`THPT` — dạng chip cũ phát ra) lẫn slug (`thpt`), vì đây là
 * đường tương thích ngược; còn route thì chỉ nhận slug (xem `slugToLevel`).
 */
export function resolveLegacyBrowseRedirect(p: {
  category?: string;
  level?: string;
}): string | null {
  if (p.category && p.category !== "all") return categoryBrowseHref(p.category);

  if (p.level && p.level !== "all") {
    const level =
      COURSE_LEVELS.find((l) => l === p.level) ?? slugToLevel(p.level.toLowerCase()) ?? null;
    return level ? levelBrowseHref(level) : null;
  }

  return null;
}
