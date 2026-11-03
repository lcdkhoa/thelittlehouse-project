import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TEACH_RAIL_WIDTH } from "@/components/AppShell/TeachShell";
import { createBrandTheme, createThemeSkin } from "./theme";

describe("skin themes", () => {
  it("createThemeSkin resolves a skin's primary into the palette", () => {
    const t = createThemeSkin("hoc-vui");
    expect(t.colorSchemes.light.palette.primary.main).toBe("#2563EB");
  });

  it("createBrandTheme still matches its brand skin (zero visual diff)", () => {
    const brand = createBrandTheme("nha-nho");
    const skin = createThemeSkin("nha-nho");
    expect(brand.colorSchemes.light.palette.primary.main).toBe(
      skin.colorSchemes.light.palette.primary.main,
    );
  });

  it("memoizes per id", () => {
    expect(createThemeSkin("hoc-vui")).toBe(createThemeSkin("hoc-vui"));
  });
});

describe("page pattern layer (D-354 pha 4)", () => {
  const baseline = (id: string) =>
    createThemeSkin(id).components?.MuiCssBaseline?.styleOverrides as Record<
      string,
      Record<string, unknown>
    >;

  it("paints the pattern on body::before as a separate, non-interactive layer", () => {
    const before = baseline("nha-nho").body["&::before"] as Record<string, unknown>;
    expect(before.content).toBe('""');
    expect(before.position).toBe("fixed");
    expect(before.zIndex).toBe(-1);
    expect(before.pointerEvents).toBe("none");
    expect(before.backgroundImage).toBe("var(--lh-page-pattern)");
    expect(before.backgroundSize).toBe("var(--lh-page-pattern-size)");
  });

  it("falls back to the default intensity when nothing wrote the user's choice", () => {
    // Khách chưa đăng nhập / render đầu tiên: `--lh-page-pattern-opacity` chưa
    // có trên `<html>`. Không có fallback thì `opacity: var(--undefined)` là
    // invalid ⇒ opacity về 1 (hoa văn ĐẬM NHẤT) chứ không phải về mặc định.
    const before = baseline("nha-nho").body["&::before"] as Record<string, unknown>;
    expect(before.opacity).toBe("var(--lh-page-pattern-opacity, 0.55)");
  });

  it("flattens itself under prefers-contrast: more, whatever the user picked", () => {
    const media = baseline("nha-nho")["@media (prefers-contrast: more)"] as Record<
      string,
      Record<string, unknown>
    >;
    expect(media["body::before"].display).toBe("none");
  });

  it("never puts the pattern on a paper surface (spec §7.4 ranh giới 1)", () => {
    // Chữ trên hoa văn là chỗ đầu tiên người mắt kém bỏ cuộc: thân bài học, đề
    // kiểm tra và thẻ khoá học đều là `background.paper`.
    const components = createThemeSkin("nha-nho").components as Record<string, unknown>;
    const paperish = JSON.stringify({
      MuiPaper: components.MuiPaper,
      MuiCard: components.MuiCard,
      MuiDialog: components.MuiDialog,
    });
    expect(paperish).not.toContain("page-pattern");
  });

  it("carries each skin's own pattern into its :root vars", () => {
    const root = baseline("muc-tim")[":root"] as Record<string, string>;
    expect(root["--lh-page-pattern"]).toContain("linear-gradient");
    expect(root["--lh-page-pattern-size"]).toBe("100% 28px, 100% 100%");
    expect(baseline("bang-xanh")[":root"]["--lh-page-pattern-size"]).toBe("auto, 100% 100%");
  });
});

describe("bậc nhãn trường của thang chữ (Đ-7 / D-384)", () => {
  it("khai subtitle2 trên thang skin (14px/600) — FieldLabel dùng variant này mà nó đang rơi về default MUI", () => {
    const t = createThemeSkin("nha-nho");
    expect(t.typography.subtitle2).toMatchObject({
      fontSize: "0.875rem",
      fontWeight: 600,
      lineHeight: 1.5,
    });
  });

  it("subtitle2 dùng họ chữ body của skin, không phải Roboto của MUI", () => {
    const t = createThemeSkin("nha-nho");
    expect(t.typography.subtitle2.fontFamily).toBe(t.typography.body2.fontFamily);
  });

  it("không mang letterSpacing của default MUI (0.00714em tính cho Roboto)", () => {
    const t = createThemeSkin("nha-nho");
    expect(t.typography.subtitle2.letterSpacing).toBeUndefined();
  });

  it("mọi skin đều có bậc này, không riêng skin chủ", () => {
    for (const id of ["nha-nho", "hoc-vui", "bang-xanh"]) {
      const t = createThemeSkin(id);
      expect(t.typography.subtitle2.fontWeight, `skin ${id}`).toBe(600);
    }
  });
});

describe("token theo vai và hoa văn chừa cột nội dung (D-433)", () => {
  const overrides = () =>
    createThemeSkin("nha-nho").components?.MuiCssBaseline?.styleOverrides as Record<
      string,
      Record<string, unknown>
    >;

  it('khai báo token kích thước và khoảng cách dưới [data-mode="teach"]', () => {
    const teach = overrides()['[data-mode="teach"]'];
    expect(teach).toBeDefined();
    expect(teach["--lh-row"]).toBe("48px");
    expect(teach["--lh-gap"]).toBe("16px");
    expect(teach["--lh-gutter"]).toBe("32px");
  });

  it('khai báo token kích thước và khoảng cách dưới [data-mode="learn"]', () => {
    const learn = overrides()['[data-mode="learn"]'];
    expect(learn).toBeDefined();
    expect(learn["--lh-row"]).toBe("64px");
    expect(learn["--lh-gap"]).toBe("28px");
    expect(learn["--lh-gutter"]).toBe("40px");
  });

  it("khai báo biến dải hoa văn mặc định và độ dịch rail cho khu giáo viên", () => {
    const root = overrides()[":root"];
    expect(root["--lh-pattern-band"]).toBe("1328px");
    expect(root["--lh-pattern-shift"]).toBe("0px");

    const teachBody = overrides()['body:has([data-mode="teach"])'];
    expect(teachBody).toBeDefined();
    expect(teachBody["--lh-pattern-shift"]).toBe("120px");
    // TEACH_RAIL_WIDTH (240px) phải khớp với --lh-pattern-shift (120px = 240/2) trong theme
    const shift = parseInt(teachBody["--lh-pattern-shift"] as string, 10);
    expect(TEACH_RAIL_WIDTH).toBe(shift * 2);
  });

  it("lớp body::before có mask-image (và WebkitMaskImage) chứa band và shift", () => {
    const before = overrides().body["&::before"] as Record<string, string>;
    expect(before.maskImage).toBeDefined();
    expect(before.WebkitMaskImage).toBeDefined();
    expect(before.maskImage).toContain("var(--lh-pattern-band)");
    expect(before.maskImage).toContain("var(--lh-pattern-shift)");
    expect(before.WebkitMaskImage).toBe(before.maskImage);
  });

  it("khối prefers-contrast: more vẫn còn nguyên để bảo toàn khả năng tiếp cận", () => {
    const media = overrides()["@media (prefers-contrast: more)"] as Record<
      string,
      Record<string, unknown>
    >;
    expect(media["body::before"].display).toBe("none");
  });

  it("khai báo --lh-tabbar-h ở :root và đệm đáy app-scroll khi có [data-tabbar] trên mobile (F2)", () => {
    const root = overrides()[":root"];
    expect(root["--lh-tabbar-h"]).toBe("56px");

    const media = overrides()["@media (max-width: 599.95px)"] as Record<
      string,
      Record<string, unknown>
    >;
    expect(media).toBeDefined();
    expect(media['body:has([data-tabbar]) [data-testid="app-scroll"]']).toBeDefined();
    expect(media['body:has([data-tabbar]) [data-testid="app-scroll"]'].paddingBottom).toBe(
      "var(--lh-tabbar-h)",
    );
  });

  it("chuỗi test-id app-scroll dùng trong luật đệm đáy khớp data-testid thật trong ClientWrapper (F8)", () => {
    const clientWrapperPath = path.resolve(process.cwd(), "src/components/ClientWrapper/index.tsx");
    const clientWrapperSrc = fs.readFileSync(clientWrapperPath, "utf-8");
    expect(clientWrapperSrc).toContain('data-testid="app-scroll"');

    const media = overrides()["@media (max-width: 599.95px)"] as Record<
      string,
      Record<string, unknown>
    >;
    expect(media).toBeDefined();
    const selector = Object.keys(media).find((k) => k.includes("data-tabbar"));
    expect(selector).toBeDefined();
    expect(selector).toContain('[data-testid="app-scroll"]');
  });
});
