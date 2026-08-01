/**
 * Dịch qua lại giữa `FilterValues` (thứ ModernFilter làm việc) và query param
 * (thứ URL/API làm việc). Thuần logic, không import React, không import Prisma.
 *
 * BẤT BIẾN QUAN TRỌNG: một nhóm không lọc thì KHÔNG CÓ KHOÁ — không bao giờ là
 * mảng rỗng. Prisma dịch `{ in: [] }` thành `WHERE x IN ()` tức khớp 0 dòng,
 * nên một mảng rỗng lọt xuống tầng dưới sẽ làm bảng trắng trơn thay vì bỏ lọc.
 */

import { dateRangeFromValue } from "./date-range";

/** Hình dạng tối thiểu mà module này cần biết về một nhóm filter. */
export interface FilterGroupShape {
  name: string;
  type: "multiselect" | "single" | "dateRange";
  options?: readonly { value: string }[];
  /**
   * Bật khi `options` là một **enum đóng** mà PHÍA SERVER cũng lọc theo đúng tập
   * đó (vd. `visibility`/`level`/`role`/`tier` — server đi qua `csvEnum`). Khi đó
   * `parseFilters` bỏ giá trị lạ để badge và kết quả nói cùng một điều.
   *
   * ĐỪNG bật cho nhóm id/facet (chủ đề, chủ sở hữu, khoá học, thẻ): server không
   * validate được id nên `?category=<id-đã-xoá>` **thực sự** lọc và cho 0 dòng —
   * lúc đó badge "1" là ĐÚNG, còn bỏ giá trị đi sẽ thành lời nói dối ngược
   * (badge 0 mà bảng trắng, không ai hiểu vì sao).
   */
  closedSet?: boolean;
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

/**
 * FilterValues → cặp query param. Nhóm không thực sự lọc bị bỏ hẳn.
 *
 * DÙNG CHO **URL**, không phải cho API: nó giữ nguyên tên nhóm (kể cả nhóm ngày)
 * để `parseFilters` đọc ngược lại được — bookmark và nút back mới chạy đúng.
 * Gửi cho API thì dùng `apiFilterParams`, ở đó nhóm ngày nở thành `from`/`to`.
 */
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

/**
 * Query param → FilterValues. Chỉ giữ nhóm có khai báo trong config.
 *
 * Nhóm khai `closedSet` + `options` thì giá trị ngoài danh sách bị **lọc bỏ**
 * (spec §6.2). Lý do: hàm này phải đọc **y như popup đọc**. `FilterChipGroup`
 * chỉ render chip thuộc `options`, nên nếu ở đây còn giữ `?visibility=DRAFT` thì
 * badge đếm 1, không chip nào sáng, mà danh sách lại không bị lọc — đúng lỗi
 * D-301 đã sửa cho `?filter=overSeats,linhTinh`.
 *
 * Nhóm id/facet (chủ đề, chủ sở hữu, khoá học, thẻ) và nhóm ngày **giữ nguyên**
 * giá trị: xem `closedSet` để biết vì sao lọc ở đó lại là một lời nói dối khác.
 */
export function parseFilters(source: ParamSource, config: FilterGroupShape[]): FilterValues {
  const out: FilterValues = {};
  for (const group of config) {
    const raw = readParam(source, group.name);
    if (!raw) continue;
    const allowed =
      group.closedSet && group.options ? new Set(group.options.map((o) => o.value)) : null;
    const parts = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .filter((s) => !allowed || allowed.has(s));
    // Mảng rỗng ⇒ bỏ hẳn khoá, KHÔNG để lọt `[]` (Prisma `{ in: [] }` khớp 0 dòng).
    if (parts.length === 0) continue;
    // "single" chỉ mang đúng một giá trị — URL nhồi thêm thì bỏ phần thừa.
    out[group.name] = group.type === "single" ? parts.slice(0, 1) : parts;
  }
  return out;
}

/**
 * `FilterValues` → query param **gửi cho API**.
 *
 * Khác `serializeFilters` đúng một điều, nhưng là điều sống còn: nhóm `dateRange`
 * KHÔNG BAO GIỜ đi ra dưới tên nhóm — nó nở thành `from`/`to` qua
 * `dateRangeFromValue`. Gửi thẳng `created=7days` là **hỏng im lặng**: API không
 * biết khoá đó, kết quả không lọc, mà UI vẫn hiện badge như đã lọc.
 *
 * Có hàm này vì chỗ dịch từng bị chép tay ở BỐN nơi (`/admin/orders`,
 * `/admin/audits`, `MediaManager`, `MediaLibraryPicker`), mỗi nơi một dòng
 * `if (key !== "created")` — tên nhóm là chuỗi cứng, nên chỉ cần một bề mặt đặt
 * tên khác (hay thêm nhóm ngày thứ hai) là rò. Ở đây loại theo **kiểu nhóm đọc
 * từ config**, không theo tên, nên không rò được nữa.
 *
 * Nhiều nhóm ngày: chỉ nhóm ĐẦU TIÊN thành `from`/`to` (mọi API hiện dùng đúng
 * một cặp mốc); các nhóm ngày sau bị bỏ qua chứ không rò ra dưới tên nhóm.
 */
export function apiFilterParams(
  values: FilterValues,
  config: FilterGroupShape[],
): Record<string, string> {
  const dates = config.filter((g) => g.type === "dateRange");
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(serializeFilters(values, config))) {
    if (!dates.some((g) => g.name === key)) out[key] = val;
  }
  const first = dates[0];
  if (first) {
    const range = dateRangeFromValue(values[first.name]);
    if (range.from) out.from = range.from;
    if (range.to) out.to = range.to;
  }
  return out;
}

/** Số NHÓM đang thực sự lọc — dùng cho badge trên nút. */
export function countActiveFilters(values: FilterValues, config: FilterGroupShape[] = []): number {
  const dates = dateRangeNames(config);
  return Object.entries(values).filter(([key, arr]) => isGroupActive(arr, dates.has(key))).length;
}
