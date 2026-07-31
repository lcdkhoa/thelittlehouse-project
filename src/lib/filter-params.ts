/**
 * Dịch qua lại giữa `FilterValues` (thứ ModernFilter làm việc) và query param
 * (thứ URL/API làm việc). Thuần logic, không import React, không import Prisma.
 *
 * BẤT BIẾN QUAN TRỌNG: một nhóm không lọc thì KHÔNG CÓ KHOÁ — không bao giờ là
 * mảng rỗng. Prisma dịch `{ in: [] }` thành `WHERE x IN ()` tức khớp 0 dòng,
 * nên một mảng rỗng lọt xuống tầng dưới sẽ làm bảng trắng trơn thay vì bỏ lọc.
 */

/** Hình dạng tối thiểu mà module này cần biết về một nhóm filter. */
export interface FilterGroupShape {
  name: string;
  type: "multiselect" | "single" | "dateRange";
}

export type FilterValues = Record<string, string[] | undefined>;

type ParamSource = URLSearchParams | Record<string, string | undefined>;

function readParam(source: ParamSource, key: string): string | undefined {
  return source instanceof URLSearchParams ? (source.get(key) ?? undefined) : source[key];
}

/** Tên các nhóm kiểu dateRange trong config — để áp luật "custom" bên dưới. */
function dateRangeNames(config: FilterGroupShape[]): Set<string> {
  return new Set(config.filter((g) => g.type === "dateRange").map((g) => g.name));
}

/**
 * Nhóm này có THỰC SỰ đang lọc không?
 *
 * Nhóm vắng mặt / mảng rỗng ⇒ không. Ngoài ra có một ca đặc biệt: nhóm
 * `dateRange` dạng `["custom"]` hay `["custom", "", ""]` nghĩa là "người dùng đã
 * bấm Tuỳ chỉnh để mở ô chọn khoảng, nhưng chưa chọn ngày nào".
 * `dateRangeFromValue` trả `{}` cho nó — tức không lọc gì — nên badge, nút Xoá
 * lọc và query param đều không được coi đây là một bộ lọc đang bật. Nếu coi là
 * bật thì badge hiện "1", trang nhảy về 1 và refetch, mà danh sách y nguyên.
 *
 * `isDateRange` phải do caller xác định từ config, KHÔNG suy từ giá trị: một
 * nhóm multiselect hoàn toàn có thể có option tên "custom", và giá trị đó thì
 * đang lọc thật.
 */
export function isGroupActive(value: string[] | undefined, isDateRange = false): boolean {
  if (!value || value.length === 0) return false;
  if (isDateRange && value[0] === "custom") return value.slice(1).some((s) => s.trim() !== "");
  return true;
}

/**
 * Bỏ mọi nhóm không thực sự lọc. `ModernFilter` gọi ngay trước khi Apply để
 * không bao giờ đẩy một nhóm rỗng ra ngoài (xem `isGroupActive`).
 */
export function pruneInactiveFilters(
  values: FilterValues,
  config: FilterGroupShape[] = [],
): FilterValues {
  const dates = dateRangeNames(config);
  const out: FilterValues = {};
  for (const [key, arr] of Object.entries(values)) {
    if (isGroupActive(arr, dates.has(key))) out[key] = arr;
  }
  return out;
}

/** FilterValues → cặp query param. Nhóm không thực sự lọc bị bỏ hẳn. */
export function serializeFilters(
  values: FilterValues,
  config: FilterGroupShape[] = [],
): Record<string, string> {
  const dates = dateRangeNames(config);
  const out: Record<string, string> = {};
  for (const [key, arr] of Object.entries(values)) {
    if (!arr || !isGroupActive(arr, dates.has(key))) continue;
    out[key] = arr.join(",");
  }
  return out;
}

/** Query param → FilterValues. Chỉ giữ nhóm có khai báo trong config. */
export function parseFilters(source: ParamSource, config: FilterGroupShape[]): FilterValues {
  const out: FilterValues = {};
  for (const group of config) {
    const raw = readParam(source, group.name);
    if (!raw) continue;
    const parts = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) continue;
    // "single" chỉ mang đúng một giá trị — URL nhồi thêm thì bỏ phần thừa.
    out[group.name] = group.type === "single" ? parts.slice(0, 1) : parts;
  }
  return out;
}

/** Số NHÓM đang thực sự lọc — dùng cho badge trên nút. */
export function countActiveFilters(values: FilterValues, config: FilterGroupShape[] = []): number {
  const dates = dateRangeNames(config);
  return Object.entries(values).filter(([key, arr]) => isGroupActive(arr, dates.has(key))).length;
}
