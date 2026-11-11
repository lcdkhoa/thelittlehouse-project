// ─── Danh mục bộ giao diện theo cấp học (D-364) ──────────────────────────────
// Cấp học là dữ liệu của TRANG CHỌN, không phải của bộ giao diện: `ThemeSkin`
// (src/themes/types.ts) cố ý chỉ chứa thứ tầng MUI/CSS đọc — màu, phông, bóng.
// Nhét "cấp học" vào đó là bắt tầng theme mang một khái niệm nó không dùng.
//
// Đây là GỢI Ý, không phải cổng: ai thích bộ nào cũng chọn được (D-356 A1).
// Bộ lọc chỉ để 5 (rồi 8, 9…) bộ không đổ hết một lượt lên màn hình.
import type { ThemeId } from "@/themes/types";

/** Cấp học mà một bộ giao diện được vẽ để hợp với. */
export type ThemeLevel = "primary" | "middle" | "high" | "neutral";

/**
 * Suy từ chính chú thích "Targeted for …" ở đầu mỗi file skin:
 * `hop-mau.ts:2` (tiểu học), `muc-tim.ts:2` (THCS), `bang-xanh.ts:2` (THPT/ĐH).
 * `hoc-vui` ("Trời xanh") cũng nhắm tiểu học; `nha-nho` là bộ mặc định trung tính.
 *
 * `Record<ThemeId, …>` chứ không phải `Partial` — thêm một `ThemeId` mới mà
 * quên khai ở đây là lỗi biên dịch, không phải một bộ lọc rỗng lúc chạy.
 */
export const THEME_LEVEL: Record<ThemeId, ThemeLevel> = {
  "nha-nho": "neutral",
  "hoc-vui": "primary",
  "hop-mau": "primary",
  "muc-tim": "middle",
  "bang-xanh": "high",
  "tia-sang": "high",
};

/** Thứ tự chip lọc trên trang. `all` luôn đứng đầu và là mặc định. */
export const LEVEL_FILTERS = ["all", "primary", "middle", "high", "neutral"] as const;

export type LevelFilter = (typeof LEVEL_FILTERS)[number];

/**
 * `null` = thẻ "Mặc định hệ thống". Nó KHÔNG mang cấp học nào (skin thật của nó
 * do thương hiệu host quyết định) nên luôn ở lại — lọc mất nó thì người dùng
 * không còn đường quay về mặc định mà không phải bỏ bộ lọc.
 */
export function matchesLevel(id: ThemeId | null, filter: LevelFilter): boolean {
  if (filter === "all" || id === null) return true;
  return THEME_LEVEL[id] === filter;
}

/**
 * Human name of the first real font in a CSS font-family stack: the first
 * single- or double-quoted name; when there is none, the first comma-separated
 * entry that is not a `var(...)`, trimmed. Empty input ⇒ "".
 */
export function displayFontName(stack: string): string {
  const quoted = stack.match(/(['"])(.*?)\1/);
  if (quoted) return quoted[2] ?? "";

  for (const part of stack.split(",")) {
    const family = part.trim();
    if (family && !family.startsWith("var(")) return family;
  }

  return "";
}
