import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const LANDING_DIR = path.resolve(__dirname);
const LANDING_FILES = [
  "GradebookProofCard.tsx",
  "GradedPaperCard.tsx",
  "MarketingSections.tsx",
  "WeekStrip.tsx",
  "index.tsx",
];

const INVALID_TOKENS = ["--lh-pen", "--lh-margin-rule", "--lh-radius-sheet"];
const HEX_COLOR_REGEX = /#[0-9a-fA-F]{3,8}/;

describe("Landing style tokens (D-444 F2)", () => {
  it("không file .tsx nào trong Landing dùng biến CSS không tồn tại (--lh-pen, --lh-margin-rule, --lh-radius-sheet)", () => {
    const allTsx = fs
      .readdirSync(LANDING_DIR)
      .filter((f) => f.endsWith(".tsx") && !f.includes(".test."));

    for (const file of allTsx) {
      const content = fs.readFileSync(path.join(LANDING_DIR, file), "utf8");
      for (const token of INVALID_TOKENS) {
        expect(content.includes(token), `${file} không được dùng biến CSS ${token}`).toBe(false);
      }
    }
  });

  it("mỗi file landing không còn chuỗi mã màu hex (#) hay màu dự phòng viết cứng", () => {
    for (const file of LANDING_FILES) {
      const content = fs.readFileSync(path.join(LANDING_DIR, file), "utf8");
      const match = content.match(HEX_COLOR_REGEX);
      expect(match, `${file} không được chứa mã màu hex (${match?.[0]})`).toBeNull();
      expect(content.includes("theme.vars ?"), `${file} không được chứa nhánh theme.vars`).toBe(
        false,
      );
    }
  });

  it("test quét phát hiện và đỏ khi có var(--lh-pen", () => {
    const fakeCode = `const x = "var(--lh-pen, #dc2626)";`;
    expect(INVALID_TOKENS.some((tok) => fakeCode.includes(tok))).toBe(true);
    expect(HEX_COLOR_REGEX.test(fakeCode)).toBe(true);
  });
});
