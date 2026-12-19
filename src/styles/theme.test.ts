import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getThemeSkin, THEME_IDS } from "@/themes/registry";
import { CHROME } from "./chrome";
import { shapeCssVars } from "./shape";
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

  it("khai báo hệ biến khung và dải hoa văn mặc định ở :root", () => {
    const root = overrides()[":root"];
    expect(root["--lh-pattern-band"]).toBe("calc(var(--lh-page-max) + 2 * var(--lh-page-pad))");
    expect(root["--lh-pattern-shift"]).toBe("0px");
    expect(root["--lh-page-max"]).toBe("1440px");
    expect(root["--lh-rail-w"]).toBe("248px");
    expect(root["--lh-rail-w-collapsed"]).toBe("72px");
    expect(root["--lh-topbar-h"]).toBe("64px");
    expect(root["--lh-control-h"]).toBe("36px");
    expect(root["--lh-nav-row"]).toBe("40px");
    expect(root["--lh-page-pad"]).toBe("16px");
  });

  it("nới --lh-page-pad theo bề rộng: 900px → 24px, 1200px → 32px", () => {
    const md = overrides()["@media (min-width: 900px)"] as Record<string, Record<string, unknown>>;
    expect(md).toBeDefined();
    expect(md[":root"]["--lh-page-pad"]).toBe("24px");

    const lg = overrides()["@media (min-width: 1200px)"] as Record<string, Record<string, unknown>>;
    expect(lg).toBeDefined();
    expect(lg[":root"]["--lh-page-pad"]).toBe("32px");
  });

  it("dịch dải hoa văn nửa bề rộng rail đang mở", () => {
    const expanded = overrides()['body:has([data-rail="expanded"])'];
    const collapsed = overrides()['body:has([data-rail="collapsed"])'];
    expect(expanded).toBeDefined();
    expect(collapsed).toBeDefined();
    expect(expanded["--lh-pattern-shift"]).toBe("124px");
    expect(collapsed["--lh-pattern-shift"]).toBe("36px");
    // Nửa bề rộng rail — cùng nguồn CHROME, không gõ số lần hai.
    expect(expanded["--lh-pattern-shift"]).toBe(`${CHROME.railWidth / 2}px`);
    expect(collapsed["--lh-pattern-shift"]).toBe(`${CHROME.railWidthCollapsed / 2}px`);
  });

  it("trả dải hoa văn về giữa dưới 900px bất kể data-rail", () => {
    const media = overrides()["@media (max-width: 899.95px)"] as Record<
      string,
      Record<string, unknown>
    >;
    expect(media).toBeDefined();
    const selector = Object.keys(media).find((k) => k.includes("data-rail"));
    expect(selector).toBeDefined();
    expect(media[selector as string]["--lh-pattern-shift"]).toBe("0px");
  });

  it("không còn luật dịch dải hoa văn riêng cho khu giáo viên", () => {
    expect(overrides()['body:has([data-mode="teach"])']).toBeUndefined();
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

describe("shape CSS variables in theme overrides (Theme 2.0 step 2)", () => {
  it("component overrides read shape variables, not numbers", () => {
    const t = createThemeSkin("nha-nho");
    expect(t.shape.borderRadius).toBe(18);
    expect(t.typography.h1.fontSize).toBe("var(--lh-h1, 2.75rem)");
    expect(t.typography.h1.fontWeight).toBe("var(--lh-heading-wt-1, 700)");
    expect(t.typography.h2.fontSize).toBe("var(--lh-h2, 2.125rem)");
    expect(t.typography.h2.fontWeight).toBe("var(--lh-heading-wt, 600)");
    expect(t.typography.h3.fontSize).toBe("var(--lh-h3, 1.6875rem)");
    expect(t.typography.h3.fontWeight).toBe("var(--lh-heading-wt, 600)");
    expect(t.typography.h4.fontSize).toBe("var(--lh-h4, 1.375rem)");
    expect(t.typography.h4.fontWeight).toBe("var(--lh-heading-wt, 600)");

    const components = t.components as Record<string, { styleOverrides?: Record<string, unknown> }>;
    const btnRoot = components.MuiButton.styleOverrides?.root as Record<string, unknown>;
    expect(btnRoot.borderRadius).toBe("var(--lh-radius-btn)");
    expect("boxShadow" in btnRoot).toBe(false);
    expect(btnRoot.variants).toContainEqual({
      props: { variant: "outlined", size: "medium" },
      style: { paddingBlock: "calc(var(--lh-density, 1) * 5px)" },
    });
    const btnContained = components.MuiButton.styleOverrides?.contained as Record<string, unknown>;
    expect(btnContained.boxShadow).toBe("var(--lh-shadow-btn)");
    expect((btnContained["&:hover"] as Record<string, unknown>)?.boxShadow).toBe(
      "var(--lh-shadow-btn)",
    );
    const btnMed = components.MuiButton.styleOverrides?.sizeMedium as Record<string, unknown>;
    expect(btnMed.paddingBlock).toBe("calc(var(--lh-density, 1) * 6px)");
    expect(Object.keys(btnMed).every((k) => !k.startsWith("&"))).toBe(true);

    const inputRoot = components.MuiOutlinedInput.styleOverrides?.root as Record<string, unknown>;
    expect(inputRoot.borderRadius).toBe("var(--lh-input-radius)");
    expect(
      (inputRoot["&.Mui-focused .MuiOutlinedInput-notchedOutline"] as Record<string, unknown>)
        ?.borderWidth,
    ).toBe("var(--lh-input-bw-focus)");
    const notched = components.MuiOutlinedInput.styleOverrides?.notchedOutline as Record<
      string,
      unknown
    >;
    expect(notched?.borderWidth).toBe("var(--lh-input-bw)");

    const chipRoot = components.MuiChip.styleOverrides?.root as Record<string, unknown>;
    expect(chipRoot.borderRadius).toBe("var(--lh-radius-chip)");
    const paperRounded = components.MuiPaper.styleOverrides?.rounded as Record<string, unknown>;
    expect(paperRounded.borderRadius).toBe("var(--lh-radius-md)");
    const tooltip = components.MuiTooltip.styleOverrides?.tooltip as Record<string, unknown>;
    expect(tooltip.borderRadius).toBe("var(--lh-radius-sm)");
  });

  it.each(THEME_IDS)("%s: MUI shape radius equals the scaled --lh-radius-md", (id) => {
    const t = createThemeSkin(id);
    const expected = shapeCssVars(getThemeSkin(id))["--mui-shape-borderRadius"];
    expect(`${t.shape.borderRadius}px`).toBe(expected);

    const sheets = t.generateStyleSheets();
    const sheetJson = JSON.stringify(sheets);
    const match = sheetJson.match(/"--mui-shape-borderRadius":"([^"]+)"/);
    expect(match?.[1]).toBe(expected);
  });
});
