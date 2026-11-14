import { describe, expect, it } from "vitest";
import { nhaNho } from "@/brands/nha-nho";
import { LESSON_TYPES } from "@/lib/validation";
import { getThemeSkin, THEME_IDS, THEMES } from "@/themes/registry";
import {
  LESSON_TYPE_COLOR_VAR,
  LESSON_TYPE_RGB_VAR,
  LESSON_TYPE_WASH_VAR,
  lessonTypeColors,
} from "./lesson-type-colors";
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

describe("semanticCssVars — màu loại bài (D-383)", () => {
  it("bơm đủ 18 biến loại bài: màu + wash là hex đặc, rgb là bộ ba kênh", () => {
    const vars = semanticCssVars(THEMES["nha-nho"].skin);
    for (const t of LESSON_TYPES) {
      expect(vars[LESSON_TYPE_COLOR_VAR[t]]).toMatch(/^#[0-9A-F]{6}$/);
      expect(vars[LESSON_TYPE_WASH_VAR[t]]).toMatch(/^#[0-9A-F]{6}$/);
      expect(vars[LESSON_TYPE_RGB_VAR[t]]).toMatch(/^\d{1,3} \d{1,3} \d{1,3}$/);
    }
  });

  it("khớp đúng giá trị lessonTypeColors trả về", () => {
    const skin = THEMES["muc-tim"].skin;
    const vars = semanticCssVars(skin);
    const colors = lessonTypeColors(skin);
    for (const t of LESSON_TYPES) {
      expect(vars[LESSON_TYPE_COLOR_VAR[t]]).toBe(colors[t].color);
      expect(vars[LESSON_TYPE_WASH_VAR[t]]).toBe(colors[t].wash);
    }
  });

  it("hai skin khác nhau cho bộ màu loại bài khác nhau", () => {
    const a = semanticCssVars(THEMES["nha-nho"].skin);
    const b = semanticCssVars(THEMES["hop-mau"].skin);
    expect(a[LESSON_TYPE_COLOR_VAR.READING]).not.toBe(b[LESSON_TYPE_COLOR_VAR.READING]);
  });

  it("mọi skin đều bơm đủ 12 biến, không skin nào thiếu", () => {
    for (const id of THEME_IDS) {
      const vars = semanticCssVars(getThemeSkin(id));
      const keys = [
        ...LESSON_TYPES.map((t) => LESSON_TYPE_COLOR_VAR[t]),
        ...LESSON_TYPES.map((t) => LESSON_TYPE_WASH_VAR[t]),
        ...LESSON_TYPES.map((t) => LESSON_TYPE_RGB_VAR[t]),
      ];
      for (const k of keys) expect(vars[k], `${id} thiếu ${k}`).toBeTruthy();
    }
  });
});

describe("semanticCssVars — skin shape tokens (D-433)", () => {
  it("emits radius and text scale CSS variables from skin shape", () => {
    const skin = THEMES["nha-nho"].skin;
    const vars = semanticCssVars(skin);
    expect(vars["--lh-radius-md"]).toBe("18px");
    expect(vars["--lh-radius-pill"]).toBe("9999px");
    expect(vars["--lh-text-2xs"]).toBe("0.6875rem");
  });
});
