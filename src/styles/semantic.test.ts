import { describe, expect, it } from "vitest";
import { nhaNho } from "@/brands/nha-nho";
import { getThemeSkin, THEME_IDS } from "@/themes/registry";
import { PAGE_PATTERN_KEYS } from "./page-pattern";
import { semanticCssVars } from "./semantic";

describe("semanticCssVars — page pattern layer (D-354 pha 4)", () => {
  it("emits the pattern as its OWN layer, leaving the flat page colour intact", () => {
    const vars = semanticCssVars(nhaNho);
    expect(vars["--lh-page-pattern"]).toContain("repeating-linear-gradient");
    expect(vars["--lh-page-pattern-size"]).toBe("auto");
    // Ranh giới của cả pha 4: `background.default` vẫn phải là một MÀU. Nhiều
    // component đọc nó làm màu nền (khay thả ClassificationField, GroupField,
    // GuestGate, DiscussionThread) — nếu gradient lọt vào đây thì các bề mặt đó
    // cũng bị kẻ sọc, đúng thứ spec §7.1 cấm.
    expect(vars["--lh-surface-page"]).toBe(nhaNho.semantic.background.default);
    expect(vars["--lh-surface-page"]).not.toContain("gradient");
    expect(vars["--lh-surface-card"]).not.toContain("gradient");
    expect(vars["--lh-surface-raised"]).not.toContain("gradient");
  });

  it("gives another skin its own pattern, not Nhà Nhỏ's", () => {
    // Hai bộ cùng emit một tên biến; nếu chuỗi giống nhau thì hoặc là hardcode
    // hoặc là quên khai — cả hai đều là lỗi. (Trước D-378 vế so sánh là brand
    // `hoc-vui`; brand đó đã bị xoá, phần thị giác ở lại làm skin.)
    expect(semanticCssVars(getThemeSkin("hoc-vui"))["--lh-page-pattern"]).not.toBe(
      semanticCssVars(nhaNho)["--lh-page-pattern"],
    );
  });

  it("every skin declares a real pattern key and emits a usable string", () => {
    expect(THEME_IDS).toHaveLength(6);
    for (const id of THEME_IDS) {
      const skin = getThemeSkin(id);
      const key = skin.semantic.background.pattern;
      expect(PAGE_PATTERN_KEYS, `${id} declares an unknown pattern "${key}"`).toContain(key);

      const vars = semanticCssVars(skin);
      // Không được để `undefined` chui vào chuỗi CSS (spec §7.2) — đó là lý do
      // `pattern` là trường BẮT BUỘC chứ không optional.
      expect(vars["--lh-page-pattern"], id).toBeTruthy();
      expect(vars["--lh-page-pattern"], id).not.toMatch(/undefined|NaN/);
      expect(vars["--lh-page-pattern-size"], id).toBeTruthy();
      expect(vars["--lh-page-pattern-size"], id).not.toMatch(/undefined|NaN/);
    }
  });

  it("gives all skins a visually distinct pattern", () => {
    const seen = THEME_IDS.map((id) => semanticCssVars(getThemeSkin(id))["--lh-page-pattern"]);
    expect(new Set(seen).size, "two skins share the same pattern string").toBe(THEME_IDS.length);
  });
});
