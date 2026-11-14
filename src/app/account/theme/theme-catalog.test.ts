import { describe, expect, it } from "vitest";
import { en } from "@/i18n/messages/en";
import { vi as viMessages } from "@/i18n/messages/vi";
import { THEME_IDS } from "@/themes/registry";
import {
  LEVEL_FILTERS,
  THEME_LEVEL,
  displayFontName,
  matchesLevel,
  type LevelFilter,
} from "./theme-catalog";

describe("theme-catalog", () => {
  // Thêm bộ giao diện thứ 6 mà quên khai cấp học ⇒ nó rơi khỏi mọi bộ lọc trừ
  // "Tất cả" mà không ai biết. Test lặp qua THEME_IDS chứ KHÔNG chép cứng danh
  // sách, nên chỗ quên đó là đỏ ngay.
  it("khai cấp học cho ĐỦ mọi bộ trong THEME_IDS", () => {
    for (const id of THEME_IDS) {
      expect(THEME_LEVEL[id], `thiếu cấp học cho "${id}"`).toBeDefined();
      expect(LEVEL_FILTERS).toContain(THEME_LEVEL[id]);
    }
  });

  it('thẻ "Mặc định hệ thống" (null) không bao giờ bị lọc mất', () => {
    for (const filter of LEVEL_FILTERS) {
      expect(matchesLevel(null, filter), `bị lọc mất ở "${filter}"`).toBe(true);
    }
  });

  it('bộ lọc "Tất cả" giữ lại mọi bộ', () => {
    for (const id of THEME_IDS) {
      expect(matchesLevel(id, "all")).toBe(true);
    }
  });

  it("mỗi bộ khớp đúng MỘT bộ lọc cấp học, không hơn", () => {
    for (const id of THEME_IDS) {
      const hits = LEVEL_FILTERS.filter((f) => f !== "all").filter((f) => matchesLevel(id, f));
      expect(hits, `"${id}" khớp ${hits.length} bộ lọc`).toEqual([THEME_LEVEL[id]]);
    }
  });

  // `translate()` trả về chính cái KHOÁ khi thiếu bản dịch (src/i18n/index.ts:44),
  // nên một bộ mới quên khai mô tả sẽ hiện chuỗi "themes.page.about.xxx" ngay
  // trên thẻ mà không hỏng gì cả. Đây là chốt chặn cho đúng chuyện đó.
  it.each([
    ["vi", viMessages],
    ["en", en],
  ] as const)("mọi bộ đều có mô tả + nhãn cấp học bằng %s", (_locale, messages) => {
    const page = (messages as typeof viMessages).themes.page;
    for (const id of THEME_IDS) {
      expect(page.about[id], `thiếu about.${id}`).toBeTruthy();
    }
    for (const level of Object.values(THEME_LEVEL)) {
      expect(page.tags[level], `thiếu tags.${level}`).toBeTruthy();
    }
  });

  it.each([
    ["muc-tim", "middle", true],
    ["muc-tim", "primary", false],
    ["hop-mau", "primary", true],
    ["bang-xanh", "high", true],
    ["nha-nho", "neutral", true],
    ["hoc-vui", "primary", true],
  ] as const)("matchesLevel(%s, %s) === %s", (id, filter, expected) => {
    expect(matchesLevel(id, filter as LevelFilter)).toBe(expected);
  });

  it("displayFontName reads the first quoted family", () => {
    const cases = [
      [
        "var(--font-bricolage), 'Bricolage Grotesque', system-ui, sans-serif",
        "Bricolage Grotesque",
      ],
      ["var(--font-literata), 'Literata', serif", "Literata"],
      ["var(--font-roboto-slab), 'Roboto Slab', serif", "Roboto Slab"],
      ["var(--font-baloo2), 'Baloo 2', system-ui, sans-serif", "Baloo 2"],
      ["var(--font-space-grotesk), 'Space Grotesk', sans-serif", "Space Grotesk"],
      [
        "var(--font-comfortaa), 'Comfortaa', var(--font-baloo2), 'Baloo 2', 'Nunito', system-ui, sans-serif",
        "Comfortaa",
      ],
    ] as const;

    for (const [stack, name] of cases) {
      expect(displayFontName(stack)).toBe(name);
    }
  });

  it("displayFontName falls back to the first plain family", () => {
    expect(displayFontName("var(--x), Georgia, serif")).toBe("Georgia");
    expect(displayFontName("")).toBe("");
  });
});
