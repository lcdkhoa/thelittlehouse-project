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

/** FilterValues → cặp query param. Nhóm rỗng bị bỏ hẳn. */
export function serializeFilters(values: FilterValues): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, arr] of Object.entries(values)) {
    if (!arr || arr.length === 0) continue;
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
export function countActiveFilters(values: FilterValues): number {
  return Object.values(values).filter((arr) => arr !== undefined && arr.length > 0).length;
}
