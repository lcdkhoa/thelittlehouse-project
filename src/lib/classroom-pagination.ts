/**
 * Phân trang cho khu quản lý lớp (`/teach/classroom`): hai bảng độc lập trên cùng một
 * URL nên mỗi bảng có tham số riêng — `coursePage`/`coursePageSize` và `inbox`/`inboxPage`.
 * Mọi giá trị đọc từ URL đều bị ép về miền hợp lệ ở đây, không để `take` tuỳ ý đi vào DB.
 */

export type InboxFilter = "toGrade" | "returned" | "overdue" | "integrity";

/** Số dòng mỗi trang của "Việc cần làm". */
export const INBOX_PAGE_SIZE = 8;
/** Các cỡ trang được chọn của bảng khóa; phần tử đầu là mặc định. */
export const COURSE_PAGE_SIZES = [8, 15, 30] as const;

const INBOX_FILTERS: readonly InboxFilter[] = ["toGrade", "returned", "overdue", "integrity"];
/** Thứ tự chọn mặc định: gấp nhất trước. */
const DEFAULT_ORDER: readonly InboxFilter[] = ["toGrade", "integrity", "returned", "overdue"];

/** Số nguyên dương từ URL; thiếu / 0 / âm / không phải số ⇒ 1. */
export function parsePositiveInt(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

/** Chỉ nhận đúng các cỡ trang đã cho phép; còn lại về mặc định. */
export function parsePageSize(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? "", 10);
  return (COURSE_PAGE_SIZES as readonly number[]).includes(n) ? n : COURSE_PAGE_SIZES[0];
}

/** Kéo trang vượt quá cuối về trang cuối; không có dữ liệu ⇒ trang 1. */
export function clampPage(page: number, total: number, pageSize: number): number {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  return Math.min(Math.max(1, page), pageCount);
}

export function sliceForPage<T>(items: readonly T[], page: number, pageSize: number): T[] {
  const from = (page - 1) * pageSize;
  return items.slice(from, from + pageSize);
}

export function parseInboxFilter(raw: string | undefined): InboxFilter | null {
  return INBOX_FILTERS.find((f) => f === raw) ?? null;
}

export function pickDefaultInbox(counts: Record<InboxFilter, number>): InboxFilter {
  return DEFAULT_ORDER.find((k) => counts[k] > 0) ?? "toGrade";
}
