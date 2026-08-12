# Màu loại bài suy từ ramp skin — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement
> this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **KHÔNG dùng subagent** — quy ước repo (`CLAUDE.md`) buộc Inline Execution.

**Goal:** Cho 6 loại bài 6 màu tách nhau ≥60° ở mọi skin, suy từ ramp của skin đang dùng; bỏ
chỗ ép `primary.main` ở đầu bài học; xoá code chết sizing icon ở `ModernEmptyState`.

**Architecture:** Một module toán màu thuần (`oklch.ts`) + một module chính sách thuần
(`lesson-type-colors.ts`) → 12 biến CSS bơm qua `semanticCssVars` (hook có sẵn, tự động được
`SkinThemeProvider` bọc lại theo subtree) → `LESSON_TYPE_META` trỏ vào biến CSS thay vì token
MUI. Không thêm cơ chế theme mới.

**Tech Stack:** TypeScript, Vitest (project `unit` cho `src/styles/**/*.test.ts`, project
`dom` cho `src/components/**` và `src/app/**/*.test.tsx`), MUI 9 `sx`, CSS variables.

**Spec:** `docs/superpowers/specs/2026-08-12-lesson-type-color-design.md`

## Global Constraints

- Nhánh làm việc: `feat/lesson-type-colors` (đã tách từ `master`). Kiểm
  `git branch --show-current` **ngay trước mỗi commit**.
- Commit tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, **KHÔNG** trailer `Co-Authored-By`.
- `npx prettier --write` **chỉ trên file vừa sửa**. **KHÔNG** `npm run format`.
- Không hardcode màu/cỡ ở component — đọc từ `theme.*` hoặc `var(--lh-*)`.
- Không thêm dark mode, không `theme.applyStyles("dark", …)`.
- Không hạ `coverage-baseline.json` hay floor trong `vitest.config.ts`.
- Bug fix phải có test **thấy ĐỎ trước** rồi mới sửa.
- AA tối thiểu **4.5:1** trên **BỐN** nền: `background.paper`, `background.default`,
  **`background.body`** (`neutral[100]` — tối nhất trong ba mặt sáng, là nền RÀNG BUỘC thật),
  và wash 12% của chính nó. Lưới hue cố định: `VIDEO 20 · ASSIGNMENT 80 · DISCUSSION 140 ·
READING 200 · AUDIO 260 · QUIZ 320`. Kẹp `L ∈ [0.42, 0.56]`.
- **`lesson-type-colors.ts` CHỈ `import type { LessonType }`** — tuyệt đối KHÔNG
  `import { LESSON_TYPES }` ở runtime. `src/lib/validation.ts:1-14` kéo zod + ~14 module
  `lib/*`, mà `semantic.ts` nằm trên đường client của **mọi** trang. Danh sách khoá runtime
  lấy từ `Object.keys(LESSON_TYPE_HUE)`; kiểu `Record<LessonType, …>` vẫn giữ bảo đảm D-282
  (thêm loại bài mà quên bảng màu ⇒ **lỗi biên dịch**). File **test** import runtime thoải mái.

---

## File Structure

| File                                              | Trách nhiệm                                                                                                          |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `src/styles/oklch.ts` **(mới)**                   | Toán màu thuần: sRGB↔OkLab/OkLCH, `maxChroma`, `contrast`, `blend`. Không biết gì về loại bài. Đ-3 sau này dùng lại. |
| `src/styles/oklch.test.ts` **(mới)**              | Test toán màu bằng giá trị đối chiếu độc lập.                                                                        |
| `src/styles/lesson-type-colors.ts` **(mới)**      | Chính sách: lưới hue + appetite + kẹp L + vòng đậm-dần tới AA. Không biết gì về React.                               |
| `src/styles/lesson-type-colors.test.ts` **(mới)** | Cổng thật: property test trên **mọi** skin × **mọi** loại bài.                                                       |
| `src/styles/semantic.ts`                          | Thêm 12 biến `--lh-lesson-*`.                                                                                        |
| `src/styles/semantic.test.ts`                     | Assert 12 biến có mặt và là hex hợp lệ.                                                                              |
| `src/components/LessonTypeIcon/index.tsx`         | `LESSON_TYPE_META` trỏ biến CSS; tile dùng biến wash. Xoá `LessonPaletteKey`.                                        |
| `src/components/LessonTypeIcon/index.test.tsx`    | Assert màu theo loại bài, không theo token MUI.                                                                      |
| `src/app/courses/components/LessonPane.tsx`       | Đ-1: bỏ 2 chỗ ép `primary.main`.                                                                                     |
| `src/app/courses/components/LessonPane.test.tsx`  | Test đỏ-trước + vòng đủ 4 vai.                                                                                       |
| `src/app/courses/components/PlayerRail.tsx`       | Chỉ thêm comment "mờ là có chủ ý".                                                                                   |
| `src/app/courses/components/PlayerRail.test.tsx`  | Test chốt icon loại bài vẫn mờ.                                                                                      |
| `src/components/ModernEmptyState/index.tsx`       | Xoá `fontSize: 38`.                                                                                                  |
| `src/components/ModernEmptyState/index.test.tsx`  | Test đỏ-trước cho attribute `width/height`.                                                                          |
| 20 call site `ModernEmptyState`                   | Truyền `size={32}`.                                                                                                  |

---

## Task 1: Toán màu OkLCH (module thuần)

**Files:**

- Create: `src/styles/oklch.ts`
- Test: `src/styles/oklch.test.ts` (project `unit`, môi trường node)

**Interfaces:**

- Consumes: không gì.
- Produces:
  - `hexToRgb(hex: string): [number, number, number]` (0..1)
  - `rgbToHex(rgb: [number, number, number]): string` (`#RRGGBB`, chữ HOA)
  - `srgbToOklch(hex: string): { L: number; C: number; h: number }`
  - `oklchToHex(L: number, C: number, h: number): string`
  - `maxChroma(L: number, h: number): number`
  - `contrast(hexA: string, hexB: string): number`
  - `blend(fg: string, bg: string, alpha: number): string`

- [ ] **Step 1: Viết test trước**

Tạo `src/styles/oklch.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { blend, contrast, hexToRgb, maxChroma, oklchToHex, rgbToHex, srgbToOklch } from "./oklch";

describe("oklch", () => {
  it("đi vòng hex → rgb → hex không mất mát", () => {
    for (const hex of ["#000000", "#FFFFFF", "#1F5C43", "#026597", "#C2410C"]) {
      expect(rgbToHex(hexToRgb(hex))).toBe(hex);
    }
  });

  it("cho L=0 với đen và L≈1 với trắng", () => {
    expect(srgbToOklch("#000000").L).toBeCloseTo(0, 3);
    expect(srgbToOklch("#FFFFFF").L).toBeCloseTo(1, 2);
  });

  it("đi vòng OkLCH → hex → OkLCH giữ được hue và L", () => {
    // #1F5C43 là primary[600] của Nhà Nhỏ.
    const a = srgbToOklch("#1F5C43");
    const b = srgbToOklch(oklchToHex(a.L, a.C, a.h));
    expect(b.L).toBeCloseTo(a.L, 2);
    expect(b.h).toBeCloseTo(a.h, 0);
  });

  it("maxChroma trả về chroma còn nằm trong sRGB, vượt một chút là ra ngoài", () => {
    const L = 0.5;
    const h = 200;
    const C = maxChroma(L, h);
    expect(C).toBeGreaterThan(0);
    // Ở đúng ngưỡng thì round-trip giữ được hue; vượt hẳn thì bị kẹp về gamut
    // nên chroma đo lại KHÔNG thể lớn hơn ngưỡng quá nhiều.
    const over = srgbToOklch(oklchToHex(L, C + 0.1, h));
    expect(over.C).toBeLessThan(C + 0.1);
  });

  it("contrast khớp giá trị WCAG đã biết", () => {
    expect(contrast("#FFFFFF", "#000000")).toBeCloseTo(21, 1);
    expect(contrast("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 5);
    // #767676 trên trắng là mốc AA kinh điển 4.54:1
    expect(contrast("#767676", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#777777", "#FFFFFF")).toBeLessThan(4.6);
  });

  it("contrast đối xứng", () => {
    expect(contrast("#1F5C43", "#FFFFFF")).toBeCloseTo(contrast("#FFFFFF", "#1F5C43"), 6);
  });

  it("blend alpha=0 ra nền, alpha=1 ra tiền cảnh", () => {
    expect(blend("#1F5C43", "#FFFFFF", 0)).toBe("#FFFFFF");
    expect(blend("#1F5C43", "#FFFFFF", 1)).toBe("#1F5C43");
  });

  it("blend 12% trên trắng ra màu gần trắng nhưng KHÁC trắng", () => {
    const wash = blend("#1F5C43", "#FFFFFF", 0.12);
    expect(wash).not.toBe("#FFFFFF");
    expect(contrast(wash, "#FFFFFF")).toBeLessThan(1.3);
  });
});
```

- [ ] **Step 2: Chạy test, phải ĐỎ**

Run: `npx vitest run src/styles/oklch.test.ts`
Expected: FAIL — `Cannot find module './oklch'`.

- [ ] **Step 3: Viết `src/styles/oklch.ts`**

```ts
// ─── Toán màu OkLCH thuần (D-383) ────────────────────────────────────────────
// Không phụ thuộc React/MUI/theme — chỉ số học, để test được bằng giá trị đối
// chiếu. Port từ script rà soát `design-review.local/derive-colors.mjs` (D-382).
// OkLCH chứ không phải HSL: HSL cho "cùng L" mà mắt thấy sáng tối khác nhau, nên
// không kiểm được tương phản một cách nhất quán giữa các hue.

const srgbToLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linToSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb;
}

export function rgbToHex([r, g, b]: Rgb): string {
  const f = (x: number) =>
    Math.round(clamp01(x) * 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  return `#${f(r)}${f(g)}${f(b)}`;
}

function srgbToOklab([r, g, b]: Rgb): [number, number, number] {
  const R = srgbToLin(r);
  const G = srgbToLin(g);
  const B = srgbToLin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToSrgb([L, a, bb]: [number, number, number]): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * bb) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * bb) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * bb) ** 3;
  return [
    linToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    linToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    linToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

const norm360 = (h: number) => ((h % 360) + 360) % 360;

const toLab = (L: number, C: number, h: number): [number, number, number] => [
  L,
  C * Math.cos((h * Math.PI) / 180),
  C * Math.sin((h * Math.PI) / 180),
];

export function srgbToOklch(hex: string): { L: number; C: number; h: number } {
  const [L, a, b] = srgbToOklab(hexToRgb(hex));
  return { L, C: Math.hypot(a, b), h: norm360((Math.atan2(b, a) * 180) / Math.PI) };
}

export const oklchToHex = (L: number, C: number, h: number): string =>
  rgbToHex(oklabToSrgb(toLab(L, C, h)));

const inGamut = ([r, g, b]: Rgb) => [r, g, b].every((c) => c >= -0.0005 && c <= 1.0005);

/** Chroma lớn nhất còn nằm trong sRGB ở độ sáng + hue này (tìm nhị phân). */
export function maxChroma(L: number, h: number): number {
  let lo = 0;
  let hi = 0.45;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklabToSrgb(toLab(L, mid, h)))) lo = mid;
    else hi = mid;
  }
  return lo;
}

const relLum = (rgb: Rgb) => {
  const [R, G, B] = rgb.map(srgbToLin);
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
};

/** Tỉ lệ tương phản WCAG 2.1 giữa hai màu đặc. */
export function contrast(hexA: string, hexB: string): number {
  const a = relLum(hexToRgb(hexA));
  const b = relLum(hexToRgb(hexB));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** Trộn `fg` ở độ mờ `alpha` lên nền ĐẶC `bg`, trả về hex đặc. */
export function blend(fg: string, bg: string, alpha: number): string {
  const f = hexToRgb(fg);
  const b = hexToRgb(bg);
  return rgbToHex(f.map((v, i) => v * alpha + b[i] * (1 - alpha)) as Rgb);
}
```

- [ ] **Step 4: Chạy test, phải XANH**

Run: `npx vitest run src/styles/oklch.test.ts`
Expected: PASS, 8 test.

- [ ] **Step 5: Commit**

```bash
git branch --show-current   # phải là feat/lesson-type-colors
npx prettier --write src/styles/oklch.ts src/styles/oklch.test.ts
git add src/styles/oklch.ts src/styles/oklch.test.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com \
  commit -m "feat(styles): thêm module toán màu OkLCH thuần (maxChroma, contrast, blend)"
```

---

## Task 2: Suy 6 màu loại bài từ ramp skin

**Files:**

- Create: `src/styles/lesson-type-colors.ts`
- Test: `src/styles/lesson-type-colors.test.ts` (project `unit`)

**Interfaces:**

- Consumes: `oklch.ts` từ Task 1 (`srgbToOklch`, `oklchToHex`, `maxChroma`, `contrast`, `blend`).
- Produces:
  - `LESSON_TYPE_HUE: Record<LessonType, number>`
  - `LESSON_TYPE_COLOR_VAR: Record<LessonType, string>` — ví dụ `"--lh-lesson-reading"`
  - `LESSON_TYPE_WASH_VAR: Record<LessonType, string>` — ví dụ `"--lh-lesson-reading-wash"`
  - `lessonTypeColors(skin: LessonColorSkin): Record<LessonType, { color: string; wash: string }>`
  - `type LessonColorSkin = Pick<BrandConfig, "semantic" | "ramps">`

- [ ] **Step 1: Viết test trước — đây là CỔNG THẬT của cả đợt**

Tạo `src/styles/lesson-type-colors.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { LESSON_TYPES } from "@/lib/validation";
import { THEMES, THEME_IDS } from "@/themes/registry";
import { blend, contrast, srgbToOklch } from "./oklch";
import {
  LESSON_TYPE_COLOR_VAR,
  LESSON_TYPE_HUE,
  LESSON_TYPE_WASH_VAR,
  lessonTypeColors,
} from "./lesson-type-colors";

const AA = 4.5;
const hueDist = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

describe("lessonTypeColors", () => {
  it("phủ đúng và đủ 6 loại bài", () => {
    expect(Object.keys(LESSON_TYPE_HUE).sort()).toEqual([...LESSON_TYPES].sort());
  });

  it("lưới hue cách đều 60 độ", () => {
    const hues = LESSON_TYPES.map((t) => LESSON_TYPE_HUE[t]);
    for (let i = 0; i < hues.length; i++) {
      for (let j = i + 1; j < hues.length; j++) {
        expect(hueDist(hues[i], hues[j])).toBeGreaterThanOrEqual(60);
      }
    }
  });

  // Vòng qua CẢ registry, nên skin thêm sau cũng bị soi mà không phải sửa test.
  for (const id of THEME_IDS) {
    describe(`skin ${id}`, () => {
      const skin = THEMES[id].skin;
      const colors = lessonTypeColors(skin);
      const card = skin.semantic.background.paper;
      const page = skin.semantic.background.default;
      const body = skin.semantic.background.body;

      it("trả về đủ 6 loại, hex hợp lệ", () => {
        for (const t of LESSON_TYPES) {
          expect(colors[t].color).toMatch(/^#[0-9A-F]{6}$/);
          expect(colors[t].wash).toMatch(/^#[0-9A-F]{6}$/);
        }
      });

      // `body` (neutral[100]) là nền TỐI NHẤT ⇒ nền ràng buộc thật. Bỏ nó ra là
      // đúng lỗi đã làm 3 màu Trời Xanh tụt 4.22–4.44 ở bản nháp spec.
      it.each([...LESSON_TYPES])("%s đạt AA trên CẢ BỐN nền", (t) => {
        const { color, wash } = colors[t];
        expect(contrast(color, card)).toBeGreaterThanOrEqual(AA);
        expect(contrast(color, page)).toBeGreaterThanOrEqual(AA);
        expect(contrast(color, body)).toBeGreaterThanOrEqual(AA);
        expect(contrast(color, wash)).toBeGreaterThanOrEqual(AA);
      });

      it("giữ đúng hue của lưới (chỉ đậm thêm, không xoay hue)", () => {
        for (const t of LESSON_TYPES) {
          expect(hueDist(srgbToOklch(colors[t].color).h, LESSON_TYPE_HUE[t])).toBeLessThan(2);
        }
      });

      it("wash đúng là màu trộn 12% lên thẻ", () => {
        for (const t of LESSON_TYPES) {
          expect(colors[t].wash).toBe(blend(colors[t].color, card, 0.12));
        }
      });

      it("mọi cặp loại bài tách nhau ≥60 độ hue trong màu ĐÃ suy", () => {
        const hs = LESSON_TYPES.map((t) => srgbToOklch(colors[t].color).h);
        for (let i = 0; i < hs.length; i++) {
          for (let j = i + 1; j < hs.length; j++) {
            expect(hueDist(hs[i], hs[j])).toBeGreaterThanOrEqual(59);
          }
        }
      });

      it("độ sáng nằm trong khoảng đã kẹp (hoặc thấp hơn do đậm thêm cho AA)", () => {
        for (const t of LESSON_TYPES) {
          expect(srgbToOklch(colors[t].color).L).toBeLessThanOrEqual(0.56 + 0.01);
        }
      });
    });
  }

  it("tên biến CSS khớp quy ước và không trùng nhau", () => {
    const all = [
      ...LESSON_TYPES.map((t) => LESSON_TYPE_COLOR_VAR[t]),
      ...LESSON_TYPES.map((t) => LESSON_TYPE_WASH_VAR[t]),
    ];
    expect(new Set(all).size).toBe(12);
    expect(LESSON_TYPE_COLOR_VAR.READING).toBe("--lh-lesson-reading");
    expect(LESSON_TYPE_WASH_VAR.READING).toBe("--lh-lesson-reading-wash");
  });

  it("skin ít bão hoà KHÔNG ra màu bùn — chroma phải theo tỉ lệ appetite", () => {
    // Bẫy đã cắn lần trước: lấy chroma THÔ từ primary[600] làm Nhà Nhỏ ra nâu bùn.
    // Nhà Nhỏ appetite ~0.82; nếu ai đó thay bằng chroma thô thì chroma ở hue 20
    // sẽ tụt hẳn so với maxChroma tại đó.
    const nhaNho = lessonTypeColors(THEMES["nha-nho"].skin);
    const video = srgbToOklch(nhaNho.VIDEO.color);
    expect(video.C).toBeGreaterThan(0.05);
  });
});
```

- [ ] **Step 2: Chạy test, phải ĐỎ**

Run: `npx vitest run src/styles/lesson-type-colors.test.ts`
Expected: FAIL — `Cannot find module './lesson-type-colors'`.

- [ ] **Step 3: Viết `src/styles/lesson-type-colors.ts`**

```ts
// ─── Màu 6 loại bài, SUY từ ramp của skin (D-383) ────────────────────────────
// Vì sao không dùng token semantic (primary/error/info/…): đo được ở D-382 là
// KHÔNG ĐỦ HUE. AUDIO và ASSIGNMENT cùng trỏ `info` nên trùng hue tuyệt đối, và
// `tia-sang` khai `primary[600]` === `info[600]` === "#026597" (tia-sang.ts:18
// và :98) nên chỉ có 5 hue phân biệt cho 6 loại bài — bất khả thi, không phải
// khó. Nên lưới hue phải ĐỘC LẬP với token semantic.
//
// Hue là lưới CỐ ĐỊNH (không quay theo primary) để giữ quy ước người dùng đã
// biết: video đỏ, thảo luận xanh lá, bài nghe xanh dương — ở MỌI skin. Phần
// "theo skin" nằm ở ĐỘ SÁNG và KHẨU VỊ BÃO HOÀ, suy từ `ramps.primary[600]`.
import type { BrandConfig } from "@/brands/types";
// CHỈ import TYPE: `@/lib/validation` kéo zod + ~14 module lib/* vào đường client
// của mọi trang qua semantic.ts → theme.ts. `import type` bị xoá lúc biên dịch nên
// không tạo cạnh runtime. Danh sách khoá lấy từ LESSON_TYPE_HUE bên dưới.
import type { LessonType } from "@/lib/validation";
import { blend, contrast, maxChroma, oklchToHex, srgbToOklch } from "./oklch";

export type LessonColorSkin = Pick<BrandConfig, "semantic" | "ramps">;

/**
 * Lưới hue cách đều 60° — tách nhau bảo đảm bởi CẤU TRÚC, ở mọi skin.
 * Đây cũng là NGUỒN KHOÁ ở runtime (thay cho `LESSON_TYPES`). Kiểu
 * `Record<LessonType, number>` vẫn làm "thêm loại bài mà quên ở đây" thành lỗi
 * biên dịch, nên bảo đảm D-282 không mất.
 */
export const LESSON_TYPE_HUE: Record<LessonType, number> = {
  VIDEO: 20,
  ASSIGNMENT: 80,
  DISCUSSION: 140,
  READING: 200,
  AUDIO: 260,
  QUIZ: 320,
};

const ALL_TYPES = Object.keys(LESSON_TYPE_HUE) as LessonType[];

const slug = (t: LessonType) => t.toLowerCase();
const varMap = (suffix: string) =>
  Object.fromEntries(ALL_TYPES.map((t) => [t, `--lh-lesson-${slug(t)}${suffix}`])) as Record<
    LessonType,
    string
  >;

export const LESSON_TYPE_COLOR_VAR = varMap("");
export const LESSON_TYPE_WASH_VAR = varMap("-wash");

/** Độ mờ của tile trong `LessonTypeIcon` — wash phải khớp con số này. */
const WASH_ALPHA = 0.12;
const AA = 4.5;
/** Kẹp độ sáng: dưới 0.42 thì skin tối (Bảng Xanh L 0.333) ra cả 6 màu gần ĐEN. */
const L_MIN = 0.42;
const L_MAX = 0.56;

/**
 * Một màu loại bài. `L` lấy từ `primary[600]` của skin (độ trầm/tươi của nó),
 * `C` là "khẩu vị bão hoà" — TỈ LỆ chroma mà ramp của skin thực sự tiêu — được
 * tiêu lại ở hue mới. Lấy chroma THÔ sẽ ra màu bùn với skin ít bão hoà.
 * Sau đó chỉ ĐẬM dần (không bao giờ nhạt đi) tới khi AA đạt trên CẢ BỐN nền.
 *
 * `body` (`neutral[100]`) là nền TỐI NHẤT trong ba mặt sáng và là nền thực sự
 * RÀNG BUỘC — bỏ sót nó làm 3 màu của Trời Xanh tụt xuống 4.22–4.44.
 * Ngược lại `wash` gần như KHÔNG bao giờ ràng buộc (đo được: `contrast(màu, wash)`
 * bằng `contrast(màu, thẻ)` tới 2 chữ số ở cả 36 ca) — giữ lại vì rẻ và đúng,
 * nhưng đừng tưởng nó là lưới an toàn.
 */
function deriveOne(
  appetite: number,
  L0: number,
  hue: number,
  card: string,
  page: string,
  body: string,
) {
  let L = Math.min(L_MAX, Math.max(L_MIN, L0));
  for (let i = 0; i < 400; i++) {
    const color = oklchToHex(L, appetite * maxChroma(L, hue), hue);
    const wash = blend(color, card, WASH_ALPHA);
    const ok =
      contrast(color, card) >= AA &&
      contrast(color, page) >= AA &&
      contrast(color, body) >= AA &&
      contrast(color, wash) >= AA;
    // Chốt an toàn để vòng lặp luôn kết thúc; với 6 skin hiện tại không bao giờ
    // chạm (đậm thêm nhiều nhất là ΔL 0.025, ở Trời Xanh/DISCUSSION).
    if (ok || L <= 0.2) return { color, wash };
    L -= 0.005;
  }
  /* c8 ignore next -- vòng lặp trên luôn return trước khi cạn 400 bước */
  throw new Error("lessonTypeColors: không hội tụ");
}

/** 6 màu + 6 wash cho một skin. Thuần: cùng input luôn cho cùng output. */
export function lessonTypeColors(
  skin: LessonColorSkin,
): Record<LessonType, { color: string; wash: string }> {
  const card = skin.semantic.background.paper;
  const page = skin.semantic.background.default;
  const body = skin.semantic.background.body;
  const base = srgbToOklch(skin.ramps.primary[600]);
  const appetite = base.C / maxChroma(base.L, base.h);
  return Object.fromEntries(
    ALL_TYPES.map((t) => [t, deriveOne(appetite, base.L, LESSON_TYPE_HUE[t], card, page, body)]),
  ) as Record<LessonType, { color: string; wash: string }>;
}
```

- [ ] **Step 4: Chạy test, phải XANH**

Run: `npx vitest run src/styles/lesson-type-colors.test.ts`
Expected: PASS. Đặc biệt phải thấy 36 case AA (6 skin × 6 loại) đều xanh.

- [ ] **Step 5: Đối chiếu với số đo của script rà soát**

Run: `node design-review.local/validate-rooms-fixed.mjs | tail -5`
Expected: `Thap nhat trong 36 mau: 4.51 -> DAT AA`, `So mau duoi AA: 0`.
Nếu code TS cho số khác script `.mjs` thì **một trong hai sai** — dừng lại, đối chiếu
từng bước, đừng "sửa test cho xanh".

- [ ] **Step 6: Commit**

```bash
git branch --show-current
npx prettier --write src/styles/lesson-type-colors.ts src/styles/lesson-type-colors.test.ts
git add src/styles/lesson-type-colors.ts src/styles/lesson-type-colors.test.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com \
  commit -m "feat(styles): suy 6 màu loại bài từ ramp skin, AA trên cả 3 nền"
```

---

## Task 3: Bơm 12 biến CSS qua `semanticCssVars`

**Files:**

- Modify: `src/styles/semantic.ts` (thêm import + 12 biến vào object trả về)
- Test: `src/styles/semantic.test.ts` (thêm describe mới)

**Interfaces:**

- Consumes: `lessonTypeColors`, `LESSON_TYPE_COLOR_VAR`, `LESSON_TYPE_WASH_VAR` (Task 2).
- Produces: 12 khoá `--lh-lesson-*` trong `semanticCssVars(brand)`. Vì
  `skinCssVars` (`src/themes/skin-css-vars.ts:34`) đã gộp `semanticCssVars`, 12 biến này tự
  động ra `:root` **và** được `SkinThemeProvider` bọc lại theo subtree — không cần sửa gì
  thêm ở tầng theme.

- [ ] **Step 1: Viết test trước**

Thêm vào cuối `src/styles/semantic.test.ts`:

```ts
describe("semanticCssVars — màu loại bài (D-383)", () => {
  it("bơm đủ 12 biến loại bài, giá trị là hex đặc", () => {
    const vars = semanticCssVars(THEMES["nha-nho"].skin);
    for (const t of LESSON_TYPES) {
      expect(vars[LESSON_TYPE_COLOR_VAR[t]]).toMatch(/^#[0-9A-F]{6}$/);
      expect(vars[LESSON_TYPE_WASH_VAR[t]]).toMatch(/^#[0-9A-F]{6}$/);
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
    const key = LESSON_TYPE_COLOR_VAR.READING;
    expect(a[key]).not.toBe(b[key]);
  });
});
```

Thêm import cần thiết vào đầu file test (giữ nguyên import đã có):

```ts
import { LESSON_TYPES } from "@/lib/validation";
import { THEMES } from "@/themes/registry";
import {
  LESSON_TYPE_COLOR_VAR,
  LESSON_TYPE_WASH_VAR,
  lessonTypeColors,
} from "./lesson-type-colors";
```

- [ ] **Step 2: Chạy test, phải ĐỎ**

Run: `npx vitest run src/styles/semantic.test.ts`
Expected: FAIL — `expected undefined to match /^#[0-9A-F]{6}$/`.

- [ ] **Step 3: Sửa `src/styles/semantic.ts`**

Thêm import cạnh `buildPagePattern`:

```ts
import {
  LESSON_TYPE_COLOR_VAR,
  LESSON_TYPE_WASH_VAR,
  lessonTypeColors,
} from "./lesson-type-colors";
```

Trong `semanticCssVars`, ngay trước `return {`:

```ts
// Màu 6 loại bài suy từ ramp của chính skin này (D-383). Đặt ở đây chứ không ở
// theme.ts để `SkinThemeProvider` bọc lại được theo subtree — học sinh thấy màu
// theo skin của CHỦ khoá học, giống mọi biến --lh-* khác.
const lessonColors = lessonTypeColors(brand);
const lessonVars = Object.fromEntries(
  Object.entries(lessonColors).flatMap(([type, { color, wash }]) => [
    [LESSON_TYPE_COLOR_VAR[type as keyof typeof LESSON_TYPE_COLOR_VAR], color],
    [LESSON_TYPE_WASH_VAR[type as keyof typeof LESSON_TYPE_WASH_VAR], wash],
  ]),
);
```

Rồi trải vào object trả về, ngay sau `"--lh-course-accent": s.primary.main,`:

```ts
    ...lessonVars,
```

**Lưu ý kiểu:** `semanticCssVars` đang nhận
`Pick<BrandConfig, "semantic" | "ramps" | "shadowRgbLight">`, đã bao gồm `semantic` và
`ramps` mà `lessonTypeColors` cần ⇒ **không cần đổi signature**.

- [ ] **Step 4: Chạy test, phải XANH**

Run: `npx vitest run src/styles/semantic.test.ts src/styles/theme.test.ts src/themes/`
Expected: PASS toàn bộ (theme.ts và skin-css-vars đi qua semanticCssVars nên phải chạy kèm).

- [ ] **Step 5: Commit**

```bash
git branch --show-current
npx prettier --write src/styles/semantic.ts src/styles/semantic.test.ts
git add src/styles/semantic.ts src/styles/semantic.test.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com \
  commit -m "feat(styles): bơm 12 biến CSS màu loại bài, tự động theo skin chủ khoá"
```

---

## Task 4: `LessonTypeIcon` đọc biến CSS thay vì token MUI

**Files:**

- Modify: `src/components/LessonTypeIcon/index.tsx:22` (xoá `LessonPaletteKey`),
  `:29-39` (`LESSON_TYPE_META`), `:61-68` (nhánh `!tile`), `:70-95` (nhánh tile)
- Test: `src/components/LessonTypeIcon/index.test.tsx` (project `dom`)

**Interfaces:**

- Consumes: `LESSON_TYPE_COLOR_VAR`, `LESSON_TYPE_WASH_VAR` (Task 2).
- Produces: `LESSON_TYPE_META: Record<LessonType, { color: string; wash: string; Icon: ComponentType<IconProps> }>`
  trong đó `color`/`wash` là chuỗi `var(--lh-lesson-…)`. `LessonPaletteKey` **bị xoá**
  (đã grep: chỉ dùng trong chính file này).

- [ ] **Step 1: Đọc test hiện có trước khi sửa**

Run: `npx vitest run src/components/LessonTypeIcon/index.test.tsx`
Ghi lại số test đang xanh — sau khi sửa phải xanh lại hết (hoặc sửa test có lý do rõ).
Nếu test cũ assert theo token MUI (`primary.main`) thì **phải cập nhật**, và ghi rõ trong
commit là đổi theo thiết kế mới chứ không phải nới test cho xanh.

- [ ] **Step 2: Viết test mới trước**

Thêm vào `src/components/LessonTypeIcon/index.test.tsx`:

```ts
describe("LessonTypeIcon — màu theo loại bài (D-383)", () => {
  it("mỗi loại bài dùng biến CSS RIÊNG, không dùng chung token", () => {
    const vars = LESSON_TYPES.map((t) => LESSON_TYPE_META[t].color);
    expect(new Set(vars).size).toBe(LESSON_TYPES.length);
  });

  it("AUDIO và ASSIGNMENT KHÔNG còn cùng màu (bug D-382)", () => {
    expect(LESSON_TYPE_META.AUDIO.color).not.toBe(LESSON_TYPE_META.ASSIGNMENT.color);
  });

  it("mọi loại bài trỏ vào biến --lh-lesson-*", () => {
    for (const t of LESSON_TYPES) {
      expect(LESSON_TYPE_META[t].color).toMatch(/^var\(--lh-lesson-[a-z]+\)$/);
      expect(LESSON_TYPE_META[t].wash).toMatch(/^var\(--lh-lesson-[a-z]+-wash\)$/);
    }
  });
});
```

Import thêm: `import { LESSON_TYPES } from "@/lib/validation";` và `LESSON_TYPE_META` (đã
export sẵn từ module).

- [ ] **Step 3: Chạy test, phải ĐỎ**

Run: `npx vitest run src/components/LessonTypeIcon/index.test.tsx`
Expected: FAIL — `LESSON_TYPE_META.AUDIO.color` là `undefined` (META hiện chỉ có `palette`).

- [ ] **Step 4: Sửa `src/components/LessonTypeIcon/index.tsx`**

Xoá dòng 22 (`export type LessonPaletteKey = …`) và thêm import:

```ts
import { LESSON_TYPE_COLOR_VAR, LESSON_TYPE_WASH_VAR } from "@/styles/lesson-type-colors";
```

Thay `LESSON_TYPE_META`:

```ts
/**
 * Sáu "phòng học" (Playful-Editorial §6): mỗi loại bài có màu + line-icon riêng.
 * Màu đi qua biến CSS `--lh-lesson-*` (D-383) chứ KHÔNG qua token semantic MUI:
 * đo được là 6 token semantic không đủ hue — `tia-sang` có
 * `primary[600] === info[600]` nên chỉ còn 5 hue phân biệt cho 6 loại bài.
 * Dùng biến CSS cũng để `SkinThemeProvider` bọc lại theo subtree được, nên học
 * sinh thấy màu theo skin của CHỦ khoá học.
 */
export const LESSON_TYPE_META: Record<
  LessonType,
  { color: string; wash: string; Icon: ComponentType<IconProps> }
> = {
  READING: { ...vars("READING"), Icon: BookOpenIcon },
  VIDEO: { ...vars("VIDEO"), Icon: PlayIcon },
  AUDIO: { ...vars("AUDIO"), Icon: HeadphonesIcon },
  QUIZ: { ...vars("QUIZ"), Icon: HelpIcon },
  DISCUSSION: { ...vars("DISCUSSION"), Icon: ChatIcon },
  ASSIGNMENT: { ...vars("ASSIGNMENT"), Icon: FileIcon },
};
```

Đặt helper `vars` NGAY TRÊN `LESSON_TYPE_META`:

```ts
const vars = (t: LessonType) => ({
  color: `var(${LESSON_TYPE_COLOR_VAR[t]})`,
  wash: `var(${LESSON_TYPE_WASH_VAR[t]})`,
});
```

**Thêm prop `data-testid` chuyển tiếp** (owner đã đồng ý). Lý do bắt buộc phải là prop chứ
không phải `data-*` tuỳ ý: `IconBase` **không** spread `...rest` — nó destructure một danh
sách cố định (`size, title, animate, className, sx, "data-testid", children` —
`IconBase.tsx:27-35`) — nên mọi `data-*` khác bị **bỏ rơi im lặng** và test sẽ xanh rỗng.
`IconBase` đã nhận sẵn `data-testid`; chỉ `LessonTypeIcon` là chưa chuyển tiếp.

Sửa signature:

```tsx
export default function LessonTypeIcon({
  type,
  size = 32,
  tile = true,
  sx,
  "data-testid": dataTestId,
}: {
  type: LessonType;
  size?: number;
  tile?: boolean;
  sx?: SxProps<Theme>;
  /** Chuyển thẳng xuống IconBase — cần cho test chốt màu/độ mờ ở player. */
  "data-testid"?: string;
}) {
```

Nhánh `!tile` — đổi `` `${meta.palette}.main` `` thành `meta.color`, và chuyển `data-testid`:

```tsx
if (!tile) {
  return (
    <Icon
      size={size}
      data-testid={dataTestId}
      sx={[{ color: meta.color }, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}
    />
  );
}
```

Nhánh tile — `sx` không còn cần callback `theme` (bỏ `mainChannel`):

```tsx
    <Box
      sx={[
        {
          width: size,
          height: size,
          borderRadius: `${radius.sm}px`,
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
          bgcolor: meta.wash,
          color: meta.color,
          "& > svg": { transition: "transform 0.15s ease" },
          "@media (hover: hover)": {
            "&:hover > svg": { transform: "rotate(-4deg) scale(1.08)" },
          },
          "@media (prefers-reduced-motion: reduce)": {
            "& > svg": { transition: "none" },
            "&:hover > svg": { transform: "none" },
          },
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
```

Và ở icon bên trong tile, chuyển tiếp `data-testid` (dòng cuối của nhánh tile):

```tsx
<Icon size={Math.round(size * 0.55)} data-testid={dataTestId} />
```

- [ ] **Step 5: Chạy test, phải XANH**

Run: `npx vitest run src/components/LessonTypeIcon/index.test.tsx`
Expected: PASS.

- [ ] **Step 6: Kiểm không có chỗ nào còn dùng `LessonPaletteKey` hay `meta.palette`**

Run: `grep -rn "LessonPaletteKey\|meta\.palette" src --include=*.ts --include=*.tsx`
Expected: **không có dòng nào**. Có dòng nào thì sửa nốt trước khi commit.

- [ ] **Step 7: Commit**

```bash
git branch --show-current
npx prettier --write src/components/LessonTypeIcon/index.tsx src/components/LessonTypeIcon/index.test.tsx
git add src/components/LessonTypeIcon/
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com \
  commit -m "refactor(player): LESSON_TYPE_META dùng biến CSS --lh-lesson-*, xoá LessonPaletteKey"
```

---

## Task 5: Đ-1 — bỏ ép `primary.main` ở `LessonPane`, chốt `PlayerRail` mờ có chủ ý

**Files:**

- Modify: `src/app/courses/components/LessonPane.tsx:350-366`
- Modify: `src/app/courses/components/PlayerRail.tsx:396-399` (**chỉ thêm comment**)
- Test: `src/app/courses/components/LessonPane.test.tsx`,
  `src/app/courses/components/PlayerRail.test.tsx` (project `dom`)

**Interfaces:**

- Consumes: `LESSON_TYPE_META` (Task 4).
- Produces: không API mới.

- [ ] **Step 1: Viết test ĐỎ trước cho `LessonPane`**

Thêm vào `src/app/courses/components/LessonPane.test.tsx`. Dùng lại đúng helper render/props
đã có sẵn trong file (đừng tự dựng props mới — file này đã có factory props; đọc đầu file rồi
tái dùng).

```tsx
describe("LessonPane — màu đầu bài theo loại bài (Đ-1, D-383)", () => {
  const eyebrow = () => document.querySelector('[data-testid="lesson-type-eyebrow"]');

  it("nhãn loại bài KHÔNG bị ép về primary.main", () => {
    renderLessonPane({ lesson: makeLesson({ type: "VIDEO" }) });
    const el = eyebrow() as HTMLElement;
    expect(el).toBeTruthy();
    // sx đổ ra class Emotion, nên đọc màu ĐÃ TÍNH thay vì el.style (luôn rỗng).
    const color = getComputedStyle(el).color;
    expect(color).not.toBe("");
  });

  it("hai loại bài khác nhau cho hai màu khác nhau", () => {
    renderLessonPane({ lesson: makeLesson({ type: "VIDEO" }) });
    const a = getComputedStyle(eyebrow() as HTMLElement).color;
    cleanup();
    renderLessonPane({ lesson: makeLesson({ type: "DISCUSSION" }) });
    const b = getComputedStyle(eyebrow() as HTMLElement).color;
    expect(a).not.toBe(b);
  });

  // D-213: bề mặt này KHÔNG được rẽ theo vai — mọi vai phải ra CÙNG một màu.
  //
  // GIỚI HẠN THẬT của test này, nói thẳng: `LessonPane` chỉ nhận `isTeacher` /
  // `canModerate` / `preview` / `isGuest`. KHÔNG có tham số nào phân biệt
  // co-teacher với admin, nên 4 vai gọi tên thực chất chỉ là 3 TỔ HỢP PROP khác
  // nhau (dòng 3 và 4 dưới đây trùng prop). Đây không phải "phủ 4 vai"; phủ thật
  // phải test ở tầng resolve prop, ngoài phạm vi đợt này.
  it.each([
    ["student", { isTeacher: false, canModerate: false, preview: false }],
    ["teacher-owner (preview)", { isTeacher: true, canModerate: true, preview: true }],
    [
      "co-teacher ACCEPTED / admin (cùng tổ hợp prop)",
      { isTeacher: true, canModerate: true, preview: false },
    ],
    ["guest", { isTeacher: false, canModerate: false, preview: false, isGuest: true }],
  ])("vai %s thấy cùng một màu loại bài", (_name, roleProps) => {
    renderLessonPane({ lesson: makeLesson({ type: "QUIZ" }), ...roleProps });
    expect(getComputedStyle(eyebrow() as HTMLElement).color).toBe(EXPECTED_QUIZ_COLOR);
  });
});
```

Trong đó `EXPECTED_QUIZ_COLOR` tính từ nguồn sự thật, **không hardcode hex**:

```tsx
// jsdom không giải biến CSS, nên assert theo chuỗi var() mà sx đặt vào.
const EXPECTED_QUIZ_COLOR = `var(${LESSON_TYPE_COLOR_VAR.QUIZ})`;
```

> **Cảnh báo môi trường (đã ghi trong memory):** jsdom **không** giải `var(--x)` thành hex, và
> `el.style.color` **luôn rỗng** khi màu đến từ `sx`. Nếu `getComputedStyle` trả rỗng cho cả
> hai loại bài thì test "hai màu khác nhau" là **xanh rỗng** — nó không bao giờ đỏ được.
> Khi gặp trường hợp đó, đổi sang assert **class Emotion khác nhau** hoặc đọc
> `LESSON_TYPE_META[type].color` trực tiếp, và ghi rõ vì sao trong comment. Phải **đột biến
> code** (đổi tạm màu QUIZ thành màu READING) để chứng minh test đỏ được.

- [ ] **Step 2: Thêm `data-testid` vào nhãn eyebrow**

`LessonPane.tsx` — thêm `data-testid="lesson-type-eyebrow"` vào `<Typography>` chứa
`labelForType(...)` (dòng ~356). Không đổi gì khác ở bước này.

- [ ] **Step 3: Chạy test, phải ĐỎ**

Run: `npx vitest run src/app/courses/components/LessonPane.test.tsx -t "màu đầu bài"`
Expected: FAIL — hiện icon và nhãn đều bị ép `primary.main` nên VIDEO và DISCUSSION ra
**cùng** màu ⇒ test "hai màu khác nhau" đỏ.

- [ ] **Step 4: Sửa `LessonPane.tsx:350-366`**

Bỏ `sx={{ color: "primary.main" }}` ở `LessonTypeIcon` và bỏ `color: "primary.main"` ở
`Typography`. Kết quả:

```tsx
            <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
              <LessonTypeIcon type={lesson.type as LessonType} tile={false} size={18} />
              <Typography
                component="span"
                variant="caption"
                data-testid="lesson-type-eyebrow"
                sx={{
                  fontWeight: 800,
                  letterSpacing: "0.09em",
                  textTransform: "uppercase",
                  color: LESSON_TYPE_META[lesson.type as LessonType].color,
                }}
              >
                {labelForType(lesson.type, t)}
              </Typography>
```

Thêm import `LESSON_TYPE_META` từ `@/components/LessonTypeIcon` (file đã import
`LessonTypeIcon` từ đó — gộp vào cùng dòng import).

- [ ] **Step 5: Chạy test, phải XANH**

Run: `npx vitest run src/app/courses/components/LessonPane.test.tsx src/app/courses/components/LessonPane.branches.test.tsx src/app/courses/components/LessonPane.notes.test.tsx`
Expected: PASS toàn bộ, kể cả test cũ.

- [ ] **Step 6: Chốt `PlayerRail` mờ có chủ ý**

Thêm comment vào `PlayerRail.tsx` ngay trên `<LessonTypeIcon>` (dòng ~396):

```tsx
{
  /* MỜ LÀ CÓ CHỦ Ý — đừng "sửa" thành màu loại bài (D-383).
                                    Hàng này đã tiêu màu cho icon TRẠNG THÁI 18px ở trên
                                    (khoá/đã xong) và cho vạch active `borderLeft`. Icon loại
                                    bài chỉ 13px — cỡ mà hue khó phân biệt nhất — nên tô màu
                                    nó là đặt HAI nghĩa màu vào một hàng. Màu loại bài đã có
                                    ở đầu bài (LessonPane) và ở PlayerProgressBar. */
}
```

Dùng `data-testid` (prop đã thêm ở Task 4 — **không** dùng `data-*` tuỳ ý, vì `IconBase`
không spread `...rest` nên nó sẽ bị bỏ rơi im lặng):

```tsx
<LessonTypeIcon
  type={lesson.type as LessonType}
  tile={false}
  size={13}
  data-testid="rail-lesson-type-icon"
  sx={{ color: "text.secondary" }}
/>
```

Thêm test vào `src/app/courses/components/PlayerRail.test.tsx`:

```tsx
it("icon loại bài ở rãnh GIỮ MỜ — quyết định có chủ ý, không phải bug (D-383)", () => {
  // Chốt lựa chọn thiết kế: nếu phiên sau đổi sang màu loại bài thì test này đỏ và
  // buộc đọc lại lý do ở comment trong PlayerRail.tsx.
  renderPlayerRail();
  const icon = screen.getAllByTestId("rail-lesson-type-icon")[0];
  expect(icon).toBeTruthy();
  // KHÔNG được là màu của loại bài.
  for (const t of LESSON_TYPES) {
    expect(icon.getAttribute("class") ?? "").not.toContain(LESSON_TYPE_COLOR_VAR[t]);
  }
});
```

> **Chứng minh test đỏ được (bắt buộc, đừng bỏ qua):** tạm đổi `sx` ở `PlayerRail` thành
> `sx={{ color: LESSON_TYPE_META[lesson.type as LessonType].color }}`, chạy lại test — phải
> thấy **ĐỎ**. Rồi hoàn nguyên. Nếu nó vẫn xanh thì assertion đang không đo gì
> (class Emotion không chứa tên biến) ⇒ đổi sang so **class giữa hai loại bài khác nhau**:
> ở rãnh, READING và VIDEO phải cho **cùng** một class màu; nếu khác nhau là đã bị tô màu.

- [ ] **Step 7: Chạy cả hai file test**

Run: `npx vitest run src/app/courses/components/LessonPane.test.tsx src/app/courses/components/PlayerRail.test.tsx`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git branch --show-current
npx prettier --write src/app/courses/components/LessonPane.tsx src/app/courses/components/PlayerRail.tsx src/app/courses/components/LessonPane.test.tsx src/app/courses/components/PlayerRail.test.tsx
git add src/app/courses/components/
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com \
  commit -m "fix(player): đầu bài học hiện màu theo loại bài, bỏ ép primary.main (Đ-1)"
```

---

## Task 6: Đ-9a — `ModernEmptyState` xoá code chết + chuẩn hoá 20 call site

**Files:**

- Modify: `src/components/ModernEmptyState/index.tsx:54`
- Test: `src/components/ModernEmptyState/index.test.tsx` (project `dom`)
- Modify (20 call site, thêm/sửa `size={32}`):
  1. `src/app/admin/certificates/RevocationQueue.tsx:85` — thêm
  2. `src/app/courses/components/BrowseCollectionClient.tsx:89` — thêm
  3. `src/app/courses/components/CoursesIndexClient.tsx:450` — thêm
  4. `src/app/courses/components/DiscussionThread.tsx:470` — `38` → `32`
  5. `src/app/my-learning/components/CourseList.tsx:60` — thêm
  6. `src/app/my-learning/notes/MyNotesList.tsx:100` — thêm
  7. `src/app/teach/classroom/components/AttentionPanel.tsx:71` — `28` → `32`
  8. `src/app/teach/classroom/components/CourseGrid.tsx:31` — `28` → `32`
  9. `src/app/teach/classroom/components/GradingQueue.tsx:65` — `28` → `32`
  10. `src/app/teach/classroom/components/StudentResults.tsx:50` — `28` → `32`
  11. `src/app/teach/classroom/[courseId]/components/FallingBehindPanel.tsx:45` — `28` → `32`
  12. `src/app/teach/classroom/[courseId]/components/ModuleProgressPanel.tsx:59` — `28` → `32`
  13. `src/app/teach/classroom/[courseId]/gradebook/page.tsx:34` — `32` → **giữ nguyên**
  14. `src/app/teach/classroom/[courseId]/students/OpenLearnersPanel.tsx:97` — `28` → `32`
  15. `src/app/teach/classroom/[courseId]/students/PendingInvitesList.tsx:81` — `28` → `32`
  16. `src/app/teach/classroom/[courseId]/students/RosterTable.tsx:306` — `28` → `32`
  17. `src/app/teach/classroom/[courseId]/students/[userId]/StudentJourney.tsx:50` — `28` → `32`
  18. `src/app/teach/components/CourseEditor.tsx:2168` — `38` → `32`
  19. `src/app/teach/components/QuizEditor.tsx:3558` — `38` → `32`
  20. `src/components/Media/MediaLibraryPicker.tsx:166` — thêm cho **CẢ HAI** nhánh
      (`kind === "AUDIO" ? <HeadphonesIcon size={32} /> : <FolderIcon size={32} />`)

**Interfaces:** không API mới — `ModernEmptyStateProps` giữ nguyên.

- [ ] **Step 1: Viết test ĐỎ trước**

Thêm vào `src/components/ModernEmptyState/index.test.tsx`:

```tsx
describe("ModernEmptyState — cỡ icon (Đ-9a, D-383)", () => {
  it("icon dựng ra đúng 32px dạng ATTRIBUTE của SVG", () => {
    // Vì sao assert attribute chứ không phải style: IconBase ghi width/height làm
    // attribute SVG (IconBase.tsx:45-46). CSS `font-size` KHÔNG đổi được attribute
    // — đó chính là lý do `"& > svg": { fontSize: 38 }` là code chết.
    const { container } = render(
      <ModernEmptyState icon={<GraduationCapIcon size={32} />} description="trống" />,
    );
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("width")).toBe("32");
    expect(svg?.getAttribute("height")).toBe("32");
  });

  it("KHÔNG dùng fontSize để định cỡ icon (code chết)", () => {
    const { container } = render(
      <ModernEmptyState icon={<GraduationCapIcon size={32} />} description="trống" />,
    );
    const slot = container.querySelector("svg")?.parentElement as HTMLElement;
    // Nếu ai đó thêm lại `fontSize` vào slot thì đây là cảnh báo: nó vô tác dụng.
    expect(getComputedStyle(slot).fontSize).not.toBe("38px");
  });
});
```

- [ ] **Step 2: Chạy test, phải ĐỎ ở test thứ hai**

Run: `npx vitest run src/components/ModernEmptyState/index.test.tsx -t "cỡ icon"`
Expected: test 1 PASS (vì call site truyền `size={32}` tường minh), test 2 **FAIL** với
`expected "38px" not to be "38px"` — chứng minh `fontSize: 38` đang thật sự nằm trên slot.

> Nếu test 2 **xanh ngay**, nghĩa là jsdom không áp `sx` vào `getComputedStyle`. Khi đó test
> này là **xanh rỗng** — thay bằng assert trên chuỗi nguồn: đọc `index.tsx` và assert nó
> không chứa `fontSize`. Ghi rõ lý do trong comment.

- [ ] **Step 3: Xoá code chết**

`src/components/ModernEmptyState/index.tsx` — xoá hẳn dòng:

```ts
            "& > svg": { fontSize: 38 },
```

- [ ] **Step 4: Chạy test, phải XANH**

Run: `npx vitest run src/components/ModernEmptyState/index.test.tsx`
Expected: PASS.

- [ ] **Step 5: Sửa 20 call site theo danh sách ở trên**

Sau khi sửa, kiểm bằng máy chứ đừng tin mắt:

```bash
grep -rn "<ModernEmptyState" -A 3 src --include=*.tsx | grep -v "\.test\." | grep "icon=" | grep -v "size={32}"
```

Expected: **không có dòng nào** (mọi call site đều đã `size={32}`; dòng
`MediaLibraryPicker` phải có `size={32}` ở cả hai nhánh ternary).

- [ ] **Step 6: Commit**

```bash
git branch --show-current
npx prettier --write src/components/ModernEmptyState/index.tsx src/components/ModernEmptyState/index.test.tsx
# và từng file call site đã sửa
git add -A
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com \
  commit -m "fix(ui): xoá fontSize code chết ở ModernEmptyState, chuẩn hoá icon 32px (Đ-9a)"
```

---

## Task 7: Kiểm toàn bộ + Decision Log + memory

**Files:**

- Modify: `docs/changelogs.html` (append `D-383` vào đuôi `DECISIONS[]`)
- Modify: memory ngoài repo

- [ ] **Step 1: Chạy full test suite**

Run: `npm run test`
Expected: xanh. Mốc đỏ của repo là **0** (D-296/D-350) ⇒ **mọi** đỏ là của nhánh này.
Ngoại lệ đã biết: `QuizEditor.test.tsx` / `CourseEditor.test.tsx` có test save-flow flaky sẵn.

- [ ] **Step 2: Lint + build**

Run: `npm run lint && npm run build`
Expected: cả hai xanh. Nếu type lỗi ở route đã bỏ, xoá `.next` rồi build lại.

- [ ] **Step 3: Kiểm coverage phần code mới**

Run: `npm run test:coverage -- src/styles/lesson-type-colors.ts src/styles/oklch.ts`
Expected: ≥70% **branches** trên code mới (D-234). **Không** hạ floor/baseline để làm xanh.

- [ ] **Step 4: Xem bằng MẮT, không chỉ tin test**

Dev server đã chạy ở `:3000` (của owner). Chụp `LessonPane` cho ≥2 loại bài và so màu.
`/courses` cần đăng nhập ⇒ nếu không có session thì **nói thẳng là chưa kiểm được bằng mắt**,
đừng báo "xong". `curl` 200 **không** chứng minh trang nhìn được.

- [ ] **Step 5: Append `D-383` vào `docs/changelogs.html`**

`Edit` phần đuôi `];` — **KHÔNG** đọc cả file (~100k token), **KHÔNG** chạy prettier lên file
này (D-381: prettier từng làm vỡ nó; nó cũng fail `--check` sẵn từ trước).

- [ ] **Step 6: Ghi memory**

Cập nhật `ui-ux-audit-2026-08-12.md` (đợt này đã thi hành phần nào) và thêm/ghép file cho
những gotcha mới; thêm dòng chỉ mục vào `MEMORY.md` nếu tạo file mới.

- [ ] **Step 7: Commit cuối**

```bash
git branch --show-current
git add docs/changelogs.html
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com \
  commit -m "docs(changelog): D-383 màu loại bài suy từ ramp skin, Đ-1/Đ-2/Đ-9a"
```

---

## Self-Review

**Spec coverage:**

| Spec                                                       | Task                        |
| ---------------------------------------------------------- | --------------------------- |
| §2.1 Đ-1 bỏ ép màu `LessonPane`                            | Task 5                      |
| §2.1 `PlayerRail` giữ mờ + comment + test chốt             | Task 5 Step 6               |
| §2.2 lưới hue cố định                                      | Task 2                      |
| §2.2 appetite + kẹp L + đậm-dần tới AA                     | Task 2                      |
| §2.2 ba nền AA (thẻ/trang/wash 12%)                        | Task 2 test                 |
| §2.2 đọc token `background.paper`, không hardcode trắng    | Task 2 (`lessonTypeColors`) |
| §2.2 12 biến qua `semanticCssVars`                         | Task 3                      |
| §2.2 `LESSON_TYPE_META` → biến CSS, xoá `LessonPaletteKey` | Task 4                      |
| §2.2 không dùng `color-mix`                                | Task 2 (wash tính trước)    |
| §2.3 Đ-9a xoá `fontSize`, 20 call site `size={32}`         | Task 6                      |
| §4 property test mọi skin × mọi loại                       | Task 2                      |
| §4 test 4 vai `LessonPane`                                 | Task 5                      |
| §4 test `ModernEmptyState` attribute                       | Task 6                      |

**Type consistency:** `lessonTypeColors` trả `{ color, wash }` — dùng nhất quán ở Task 3
(`semantic.ts`) và Task 4 (`LESSON_TYPE_META`). `LESSON_TYPE_COLOR_VAR`/`LESSON_TYPE_WASH_VAR`
trả **tên biến trần** (`--lh-lesson-reading`); chỗ nào cần `var(...)` thì tự bọc — Task 3 dùng
tên trần làm khoá object, Task 4 bọc `var()`. Đã kiểm khớp.

**Placeholder scan:** không có TBD/TODO; mọi bước có lệnh chạy và kết quả mong đợi cụ thể.
