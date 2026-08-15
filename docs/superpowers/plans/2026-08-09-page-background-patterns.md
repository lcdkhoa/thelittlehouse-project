# Hoa văn nền theo bộ giao diện (D-354 pha 4) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this
> plan task-by-task (repo rule: Inline Execution, KHÔNG dùng subagent — CLAUDE.md §Conventions).
> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mỗi bộ giao diện mang một hoa văn nền riêng (gradient CSS thuần, 0 byte ảnh), vẽ ở một
tầng riêng chồng lên nền phẳng, với độ đậm là **lựa chọn thật của người dùng** (Nền phẳng · Nhạt ·
Rõ) lưu trên tài khoản.

**Architecture:** Hoa văn KHÔNG đi vào `background.default` (token đó đang được dùng làm **màu** ở
`ClassificationField.tsx:300`, `GroupField.tsx:64`, `GuestGate.tsx:69`, `DiscussionThread.tsx:242`
— biến nó thành gradient thì mọi khay thả cũng kẻ sọc). Thay vào đó: một **khoá** hoa văn khai
trên từng skin (`SemanticScheme.background.pattern`), một hàm dựng chuỗi CSS **từ ramp của chính
skin đó** (`src/styles/page-pattern.ts`), phát ra thành `--lh-page-pattern` / `--lh-page-pattern-size`
qua `semanticCssVars` (đúng lối 3 token gradient đã có ở `semantic.ts:59-66`), và vẽ ở
`body::before` (`position: fixed`, `z-index: -1`, `pointer-events: none`) trong `MuiCssBaseline`.
Độ đậm là biến thứ ba `--lh-page-pattern-opacity`, đến từ **người dùng** chứ không phải skin — lưu
ở `User.patternIntensity` qua Better Auth `additionalFields` (đúng cơ chế `themePreset` đang dùng,
`auth-server.ts:181`), in sẵn trên `<html>` ở root layout để không chớp, và cập nhật tại chỗ khi
đổi.

**Tech Stack:** Next.js 16 App Router · React 19 · MUI 9 (cssVariables mode) · Emotion · Prisma 7 ·
Better Auth · Vitest + Testing Library.

## Global Constraints

- **Không hạ** `coverage-baseline.json` hay floor trong `vitest.config.ts`. Ngưỡng merge cho feature
  này: ~70% coverage trên code mới (D-234).
- **Không** thêm dark mode (D-157). Không `theme.applyStyles("dark", …)`, không `[data-color-scheme]`.
- **Không** hardcode màu — hoa văn phải suy từ `ramps.*` bằng template string, đúng cảnh báo spec
  §13.2. Chép cứng hex là sai.
- Mọi chữ người dùng thấy phải có **cả vi và en** (`src/i18n/messages/{vi,en}.ts`).
- `ModernToggle` là công tắc duy nhất (D-285) — không import `Switch` của MUI. Ở plan này không cần
  công tắc nào (dùng `MenuItem` + `Radio` như bộ chọn skin sẵn có).
- Commit tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, **không** có trailer `Co-Authored-By`.
- Chỉ chạy `npx prettier --write` trên **đúng file đã sửa**; **không bao giờ** `npm run format`.
- `prisma migrate dev` hỏng vĩnh viễn trong repo này (shadow DB thiếu schema `auth` của Supabase) —
  migration phải **viết tay** rồi `npm run db:migrate:deploy`.
- Lệnh test là `npm test` (= `vitest run`). **Không có** `npm run test:run`.
- `npm run build` đỏ ở `.next/dev/types/validator.ts` là artefact cũ ⇒ `rm -rf .next` rồi build lại.

## Ranh giới cứng của spec §7.4 — không thương lượng

1. Hoa văn **chỉ chạm nền trang**. Không bao giờ lên `background.paper` (thân bài học, đề kiểm tra,
   thẻ khoá học).
2. **Tự phẳng** dưới `prefers-contrast: more`.
3. "Nền phẳng" là **lựa chọn người dùng thật**, không phải nút demo.
4. Hoa văn theme **không được đè** nền khoá học của giáo viên (`Course.bgType/bgColor/bgImage`);
   trong player, nền khoá học thắng.

## Bẫy đã biết — đừng phát hiện lại

- **`ClientWrapper` mới là khung cuộn** (`src/components/ClientWrapper/index.tsx:41` `overflow:"auto"`),
  không phải `body`. Nó **hiện không sơn nền** nên lớp `fixed` lọt qua. Ai thêm nền cho nó là hoa văn
  **biến mất mà không báo lỗi** ⇒ Task 3 phải có test chốt điều này.
- `body::before` với `z-index:-1` chỉ nhìn thấy được vì nền của `body` được **propagate lên canvas**
  (html không có background). jsdom **không tính layout** nên test đơn vị không bao giờ chứng minh
  được điều này ⇒ Task 8 bắt buộc kiểm bằng trình duyệt thật.
- `semanticCssVars` được gọi **hai nơi**: `theme.ts` (:root) và `skin-css-vars.ts` (subtree của skin
  chủ khoá học). Thêm biến vào đó thì subtree cũng nhận — vô hại (chỉ `:root` được `body::before`
  đọc) nhưng phải biết là có.

## File Structure

| File                                                                                    | Trách nhiệm                                                                                                                         |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `src/styles/page-pattern.ts` (mới)                                                      | `PagePatternKey`, `PATTERN_INTENSITY`, `buildPagePattern(key, ramps)` → `{ image, size }`. Nơi DUY NHẤT biết chuỗi CSS của hoa văn. |
| `src/styles/page-pattern.test.ts` (mới)                                                 | Chốt: suy từ ramp (đổi ramp ⇒ đổi chuỗi), `none` ⇒ rỗng, đủ 5 khoá.                                                                 |
| `src/brands/types.ts`                                                                   | Thêm `pattern: PagePatternKey` vào `SemanticScheme.background` (**bắt buộc**, không optional — TS ép cả hai brand khai).            |
| `src/brands/nha-nho.ts` · `hoc-vui.ts`                                                  | Khai `pattern: "linen"` / `"clouds"`.                                                                                               |
| `src/themes/skins/{hop-mau,muc-tim,bang-xanh}.ts`                                       | Khai `pattern: "crayon"` / `"ruled"` / `"chalk"`.                                                                                   |
| `src/styles/semantic.ts`                                                                | Phát `--lh-page-pattern` + `--lh-page-pattern-size`.                                                                                |
| `src/styles/theme.ts`                                                                   | `body::before` trong `MuiCssBaseline` + nhánh `prefers-contrast: more`.                                                             |
| `prisma/schema.prisma` + `prisma/migrations/…`                                          | Cột `User.patternIntensity String?`.                                                                                                |
| `src/lib/auth-server.ts` · `src/lib/auth.ts`                                            | Trường Better Auth + kiểu `AuthUser`.                                                                                               |
| `src/themes/server.ts` · `ThemePreferenceContext.tsx`                                   | Đem giá trị từ server xuống client.                                                                                                 |
| `src/lib/validation.ts` · `src/app/api/account/theme/route.ts`                          | Nhận & lưu.                                                                                                                         |
| `src/app/layout.tsx` · `src/app/Providers.tsx` · `src/themes/PagePatternVars.tsx` (mới) | In sẵn biến trên `<html>` (không chớp) + cập nhật tại chỗ khi đổi.                                                                  |
| `src/components/Header/components/HeaderAuth.tsx`                                       | Mục "Hoa văn nền" trong menu tài khoản.                                                                                             |
| `src/i18n/messages/{vi,en}.ts`                                                          | `themes.pattern.*`.                                                                                                                 |

---

### Task 1: Tầng dựng hoa văn từ ramp

**Files:**

- Create: `src/styles/page-pattern.ts`
- Test: `src/styles/page-pattern.test.ts`

**Interfaces:**

- Produces:
  - `export type PagePatternKey = "linen" | "clouds" | "crayon" | "ruled" | "chalk" | "none"`
  - `export type PatternIntensity = "flat" | "soft" | "bold"`
  - `export const PATTERN_INTENSITY: Record<PatternIntensity, string>` = `{ flat: "0", soft: "0.55", bold: "1" }`
  - `export const DEFAULT_PATTERN_INTENSITY: PatternIntensity` = `"soft"`
  - `export function isPatternIntensity(v: unknown): v is PatternIntensity`
  - `export function buildPagePattern(key: PagePatternKey, ramps: BrandRamps): { image: string; size: string }`
    — `key === "none"` ⇒ `{ image: "none", size: "auto" }`.

**Chuỗi CSS nguyên văn** (spec §13.2) — hex trong spec là **giá trị mẫu**, ở đây phải suy từ ramp
theo bảng dưới (`rgba()` dựng từ hex bằng helper nội bộ `rgba(hex, alpha)`):

| key      | dùng shade nào                                                  | `size`                 |
| -------- | --------------------------------------------------------------- | ---------------------- |
| `linen`  | `primary[600]` ở .05 và .04                                     | `auto`                 |
| `clouds` | `primary[600]` ở .16 + trắng `neutral[0]` .95/.9                | `100% 100%`            |
| `crayon` | `primary[600]` .20/.14 · `accent[600]` .18 · `premium[500]` .22 | `68px 68px`            |
| `ruled`  | `primary[600]` .12 · `accent[600]` .30                          | `100% 28px, 100% 100%` |
| `chalk`  | `primary[600]` .055 + trắng `neutral[0]` .8                     | `auto, 100% 100%`      |

- [ ] **Step 1: Write the failing test**

```ts
// src/styles/page-pattern.test.ts
import { describe, expect, it } from "vitest";
import { nhaNho } from "@/brands/nha-nho";
import {
  buildPagePattern,
  DEFAULT_PATTERN_INTENSITY,
  isPatternIntensity,
  PATTERN_INTENSITY,
  type PagePatternKey,
} from "./page-pattern";

const KEYS: PagePatternKey[] = ["linen", "clouds", "crayon", "ruled", "chalk"];

describe("buildPagePattern", () => {
  it("derives every pattern from the skin's own ramp, never a hardcoded hex", () => {
    // The spec (§13.2) writes the strings with nha-nho's hex baked in. If the
    // builder copied those literals, recolouring the ramp would leave the
    // pattern behind — this is the test that makes that impossible.
    const recoloured = {
      ...nhaNho.ramps,
      primary: { ...nhaNho.ramps.primary, 600: "#ABCDEF" },
    };
    for (const key of KEYS) {
      const before = buildPagePattern(key, nhaNho.ramps).image;
      const after = buildPagePattern(key, recoloured).image;
      expect(after, `${key} ignored the ramp`).not.toBe(before);
      expect(after, `${key} kept the old primary`).toContain("171,205,239"); // #ABCDEF
    }
  });

  it("emits no image for `none` so a skin can opt out explicitly", () => {
    expect(buildPagePattern("none", nhaNho.ramps)).toEqual({ image: "none", size: "auto" });
  });

  it("gives linen a repeating weave and ruled a 28px line rhythm", () => {
    expect(buildPagePattern("linen", nhaNho.ramps).image).toContain(
      "repeating-linear-gradient(45deg",
    );
    expect(buildPagePattern("ruled", nhaNho.ramps).size).toBe("100% 28px, 100% 100%");
    expect(buildPagePattern("crayon", nhaNho.ramps).size).toBe("68px 68px");
  });

  it("never emits `undefined` or `NaN` inside a CSS string", () => {
    for (const key of [...KEYS, "none" as const]) {
      const { image, size } = buildPagePattern(key, nhaNho.ramps);
      expect(image).not.toMatch(/undefined|NaN/);
      expect(size).not.toMatch(/undefined|NaN/);
    }
  });
});

describe("intensity", () => {
  it("maps the three user choices onto real opacities", () => {
    expect(PATTERN_INTENSITY).toEqual({ flat: "0", soft: "0.55", bold: "1" });
    expect(DEFAULT_PATTERN_INTENSITY).toBe("soft");
  });

  it("rejects anything that is not one of the three", () => {
    expect(isPatternIntensity("soft")).toBe(true);
    expect(isPatternIntensity("0.55")).toBe(false);
    expect(isPatternIntensity(null)).toBe(false);
    expect(isPatternIntensity(undefined)).toBe(false);
  });
});
```

- [ ] **Step 2: Run test, expect FAIL** — `npx vitest run src/styles/page-pattern.test.ts`
      (Cannot find module './page-pattern').
- [ ] **Step 3: Implement `src/styles/page-pattern.ts`** — helper `rgba(hex, a)` parse `#RRGGBB` →
      `rgba(r,g,b,a)`; một `switch` trên `key` dựng đúng 5 chuỗi ở bảng trên.
- [ ] **Step 4: Run test, expect PASS.**
- [ ] **Step 5: Commit** — `feat(theme): add page-pattern builder derived from each skin's ramp`

---

### Task 2: Khai hoa văn trên cả 5 bộ + phát ra CSS var

**Files:**

- Modify: `src/brands/types.ts` (thêm `pattern` vào `SemanticScheme.background`)
- Modify: `src/brands/nha-nho.ts`, `src/brands/hoc-vui.ts`
- Modify: `src/themes/skins/hop-mau.ts`, `muc-tim.ts`, `bang-xanh.ts`
- Modify: `src/styles/semantic.ts`
- Test: `src/styles/semantic.test.ts` (thêm), `src/themes/skins/skins.test.ts` (thêm)

**Interfaces:**

- Consumes: `buildPagePattern`, `PagePatternKey` (Task 1).
- Produces: `semanticCssVars(skin)` phát thêm `--lh-page-pattern` và `--lh-page-pattern-size`.

`pattern` là trường **bắt buộc** — spec §7.2: để optional thì `undefined` chui vào chuỗi CSS.
TypeScript sẽ báo đỏ cả 5 file skin cho tới khi khai đủ; đó là điều mong muốn.

- [ ] **Step 1: Write the failing tests**

```ts
// thêm vào src/styles/semantic.test.ts
it("emits the page-pattern layer for every skin (D-354 pha 4)", () => {
  const vars = semanticCssVars(nhaNho);
  expect(vars["--lh-page-pattern"]).toContain("repeating-linear-gradient");
  expect(vars["--lh-page-pattern-size"]).toBe("auto");
  // Nền phẳng vẫn là NỀN PHẲNG: hoa văn không được lẫn vào token màu.
  expect(vars["--lh-surface-page"]).toBe(nhaNho.semantic.background.default);
  expect(vars["--lh-surface-page"]).not.toContain("gradient");
});
```

```ts
// thêm vào src/themes/skins/skins.test.ts, trong verifySkinStructure
expect(
  skin.semantic.background.pattern,
  `${name} must declare a page pattern (D-354 pha 4 — no undefined in CSS)`,
).toMatch(/^(linen|clouds|crayon|ruled|chalk|none)$/);
```

- [ ] **Step 2: Run tests, expect FAIL** (`--lh-page-pattern` undefined; `pattern` không tồn tại).
- [ ] **Step 3: Implement** — thêm `pattern: PagePatternKey` vào `SemanticScheme.background`; khai
      `linen`/`clouds`/`crayon`/`ruled`/`chalk`; trong `semanticCssVars` gọi
      `buildPagePattern(s.background.pattern, ramps)` và phát 2 biến.
- [ ] **Step 4: Run tests + `npx tsc --noEmit`, expect PASS.**
- [ ] **Step 5: Commit** — `feat(theme): declare a page pattern on all five skins`

---

### Task 3: Vẽ ở `body::before` + tự phẳng khi `prefers-contrast: more`

**Files:**

- Modify: `src/styles/theme.ts` (`MuiCssBaseline.styleOverrides`)
- Test: `src/styles/theme.test.ts` (thêm), `src/components/ClientWrapper/index.test.tsx` (thêm)

CSS đưa vào `styleOverrides`:

```ts
body: {
  WebkitFontSmoothing: "antialiased",
  MozOsxFontSmoothing: "grayscale",
  // Hoa văn nền (D-354 pha 4) — TẦNG RIÊNG chồng lên nền phẳng, không phải
  // `background.default`. `fixed` để không cuộn theo nội dung (khung cuộn thật
  // là ClientWrapper, không phải body); `z-index:-1` để nằm dưới mọi nội dung
  // nhưng vẫn trên nền canvas; `pointer-events:none` để không nuốt chuột.
  "&::before": {
    content: '""',
    position: "fixed",
    inset: 0,
    zIndex: -1,
    pointerEvents: "none",
    backgroundImage: "var(--lh-page-pattern)",
    backgroundSize: "var(--lh-page-pattern-size)",
    opacity: "var(--lh-page-pattern-opacity, 0.55)",
  },
},
// Người bật "tăng tương phản" ở HĐH thì hoa văn TẮT HẲN, bất kể người dùng
// chọn gì (spec §7.4 ranh giới 2). `display:none` chứ không phải opacity:0 —
// một lớp fixed trong suốt vẫn là một lớp phải hợp thành.
"@media (prefers-contrast: more)": {
  "body::before": { display: "none" },
},
```

- [ ] **Step 1: Write the failing tests**

```ts
// src/styles/theme.test.ts
it("paints the page pattern on body::before, never on a paper surface (D-354 pha 4)", () => {
  const theme = createThemeSkin("nha-nho");
  const base = theme.components?.MuiCssBaseline?.styleOverrides as Record<string, any>;
  const before = base.body["&::before"];
  expect(before.position).toBe("fixed");
  expect(before.zIndex).toBe(-1);
  expect(before.pointerEvents).toBe("none");
  expect(before.backgroundImage).toBe("var(--lh-page-pattern)");
  expect(before.opacity).toBe("var(--lh-page-pattern-opacity, 0.55)");
  // Ranh giới cứng: KHÔNG có hoa văn trên bề mặt giấy.
  expect(JSON.stringify(base.MuiPaper ?? {})).not.toContain("page-pattern");
});

it("flattens itself under prefers-contrast: more", () => {
  const theme = createThemeSkin("nha-nho");
  const base = theme.components?.MuiCssBaseline?.styleOverrides as Record<string, any>;
  expect(base["@media (prefers-contrast: more)"]["body::before"].display).toBe("none");
});
```

```tsx
// src/components/ClientWrapper/index.test.tsx
it("never paints its own background — an opaque scroll shell would eat the fixed pattern layer", () => {
  // Bẫy spec §7.5: ClientWrapper là khung cuộn (overflow:auto). Lớp hoa văn là
  // `position:fixed` phía sau nó. Nếu ai đó cho nó `background`/`bgcolor`, hoa
  // văn biến mất TRÊN MỌI TRANG mà không có lỗi nào nổ ra. Test này là cầu chì.
  const { container } = render(<ClientWrapper>x</ClientWrapper>);
  const shell = container.firstElementChild as HTMLElement;
  const style = getComputedStyle(shell);
  expect(style.backgroundImage === "" || style.backgroundImage === "none").toBe(true);
  expect(["", "rgba(0, 0, 0, 0)", "transparent"]).toContain(style.backgroundColor);
});
```

- [ ] **Step 2: Run tests, expect FAIL** (`base.body["&::before"]` undefined).
- [ ] **Step 3: Implement** trong `buildSkinTheme`.
- [ ] **Step 4: Run tests, expect PASS.**
- [ ] **Step 5: Commit** — `feat(theme): paint the page pattern on body::before`

---

### Task 4: Cột `User.patternIntensity` (schema + migration viết tay)

**Files:**

- Modify: `prisma/schema.prisma` (model `User`)
- Create: `prisma/migrations/<timestamp>_add_user_pattern_intensity/migration.sql`

```sql
-- Hoa văn nền: độ đậm do người dùng chọn (D-354 pha 4).
-- NULL = chưa chọn ⇒ mặc định "soft" (Nhạt) giải ở tầng ứng dụng, không ở DB:
-- đổi mặc định sau này là một dòng TS, không phải một migration.
ALTER TABLE "littlehouse"."users" ADD COLUMN "pattern_intensity" TEXT;
```

- [ ] **Step 1:** Thêm `patternIntensity String? @map("pattern_intensity")` vào model `User`.
- [ ] **Step 2:** Xác minh tên bảng/schema thật trước khi viết SQL —
      `grep -n "@@map" -B 30 prisma/schema.prisma | grep -A2 "model User"`. **Không đoán.**
- [ ] **Step 3:** Viết tay `migration.sql` (thư mục theo đúng định dạng migration `_init` sẵn có).
- [ ] **Step 4:** `npm run db:generate` rồi `npm run db:migrate:deploy`.
- [ ] **Step 5:** Xác minh trên DB thật bằng script tsx **đặt trong repo** rồi xoá ngay
      (ngoài repo là `MODULE_NOT_FOUND`): đọc `information_schema.columns` cho `pattern_intensity`.
- [ ] **Step 6: Commit** — `feat(db): add User.patternIntensity for the page-pattern control`

---

### Task 5: Đem giá trị đi hết vòng — Better Auth → server → context

**Files:**

- Modify: `src/lib/auth-server.ts` (`additionalFields`), `src/lib/auth.ts` (kiểu + 2 chỗ đọc session)
- Modify: `src/themes/server.ts` (`ThemePreference` + `getThemePreference`)
- Modify: `src/themes/ThemePreferenceContext.tsx`
- Modify: `src/lib/validation.ts` (`updateThemeSchema`)
- Modify: `src/app/api/account/theme/route.ts`
- Test: `src/themes/server.test.ts`, `src/app/api/account/theme/route.test.ts`

**Interfaces:**

- `ThemePreference` = `{ themePreset: string | null; patternIntensity: PatternIntensity }`
  — **đã giải mặc định** ở server (`null`/giá trị lạ ⇒ `"soft"`), nên client không bao giờ thấy `null`.
- `updateThemeSchema` nhận **cả hai trường, cả hai optional** (PATCH bán phần). Cảnh báo D-279/280:
  `.partial()` **vẫn giữ `.default()`** — schema này **không được** có `.default()` trên
  `patternIntensity`, nếu không PATCH chỉ đổi theme sẽ **âm thầm ghi đè** độ đậm về mặc định.

- [ ] **Step 1: Write the failing tests**

```ts
// src/themes/server.test.ts
it("resolves the default intensity for a user who never chose (D-354 pha 4)", async () => {
  expect(await getThemePreference({ patternIntensity: null })).toEqual({
    themePreset: null,
    patternIntensity: "soft",
  });
});
it("falls back to the default for a value the app no longer knows", async () => {
  const pref = await getThemePreference({ patternIntensity: "sparkles" });
  expect(pref.patternIntensity).toBe("soft");
});
it("gives an anonymous visitor the default, not a crash", async () => {
  expect((await getThemePreference(null)).patternIntensity).toBe("soft");
});
```

```ts
// src/app/api/account/theme/route.test.ts
it("changing only the theme must NOT reset the pattern intensity (D-279/280)", async () => {
  await PATCH(req({ themePreset: "muc-tim" }));
  expect(updateUser).toHaveBeenCalledWith(
    expect.objectContaining({ body: { themePreset: "muc-tim" } }),
  );
  expect(Object.keys(updateUser.mock.calls[0][0].body)).not.toContain("patternIntensity");
});
it("rejects an intensity outside the three choices with 400", async () => {
  const res = await PATCH(req({ patternIntensity: "extreme" }));
  expect(res.status).toBe(400);
});
it("accepts a pattern-only PATCH", async () => {
  const res = await PATCH(req({ patternIntensity: "flat" }));
  expect(res.status).toBe(200);
});
```

- [ ] **Step 2: Run tests, expect FAIL.**
- [ ] **Step 3: Implement.** `auth-server.ts`: `patternIntensity: { type: "string", required: false,
    defaultValue: null, input: true }` (đúng khuôn `themePreset:181` — `input: true` là thứ khiến
      `updateUser` không ném `FIELD_NOT_ALLOWED`). Route chỉ đưa vào `body` những khoá **thực sự có
      mặt** trong payload.
- [ ] **Step 4: Run tests, expect PASS.**
- [ ] **Step 5: Commit** — `feat(theme): persist the pattern intensity on the account`

---

### Task 6: In biến ra `<html>` (không chớp) + cập nhật tại chỗ

**Files:**

- Create: `src/themes/PagePatternVars.tsx` (+ `.test.tsx`)
- Modify: `src/app/layout.tsx`, `src/app/Providers.tsx`

Root layout đã có `themePreference` trong `Promise.all` — **không thêm `await` mới** (bài học D-355).
`<html>` nhận `style={{ "--lh-page-pattern-opacity": PATTERN_INTENSITY[themePreference.patternIntensity] }}`
để lần sơn đầu tiên đã đúng; `PagePatternVars` (client, không render gì) ghi lại biến đó lên
`document.documentElement` mỗi khi context đổi, để bấm menu là thấy ngay.

- [ ] **Step 1: Write the failing test**

```tsx
// src/themes/PagePatternVars.test.tsx
it("writes the chosen intensity onto the document root and follows a change", () => {
  const { rerender } = render(<Wrapper intensity="flat" />);
  expect(document.documentElement.style.getPropertyValue("--lh-page-pattern-opacity")).toBe("0");
  rerender(<Wrapper intensity="bold" />);
  expect(document.documentElement.style.getPropertyValue("--lh-page-pattern-opacity")).toBe("1");
});
it("renders nothing visible", () => {
  const { container } = render(<Wrapper intensity="soft" />);
  expect(container).toBeEmptyDOMElement();
});
```

- [ ] **Step 2: Run test, expect FAIL.**
- [ ] **Step 3: Implement** component + nối vào layout/Providers.
- [ ] **Step 4: Run test, expect PASS.**
- [ ] **Step 5: Commit** — `feat(theme): apply the pattern intensity without a flash`

---

### Task 7: Bộ chọn "Hoa văn nền" trong menu tài khoản

**Files:**

- Modify: `src/components/Header/components/HeaderAuth.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`
- Test: `src/components/Header/components/HeaderAuth.test.tsx`

i18n: `themes.pattern.label` ("Hoa văn nền" / "Background pattern"), `themes.pattern.flat`
("Nền phẳng" / "Flat"), `themes.pattern.soft` ("Nhạt" / "Soft"), `themes.pattern.bold`
("Rõ" / "Bold").

Đặt **dưới** danh sách skin, **trên** `<Divider />` của "Đăng xuất" (D-357 finding 6 đã phải khôi
phục đúng cái `Divider` này — đừng làm mất lần nữa). Cùng khuôn lạc quan + rollback như `chooseTheme`.

- [ ] **Step 1: Write the failing tests**

```tsx
it("lets any signed-in user pick a pattern intensity — no tier gate (D-356 A1)", async () => {
  renderAuth({ tier: "free", role: "student" });
  await openMenu();
  expect(screen.getByText("Nền phẳng")).toBeInTheDocument();
});
it("PATCHes only the intensity, leaving the theme preset untouched", async () => {
  renderAuth();
  await openMenu();
  await userEvent.click(screen.getByText("Rõ"));
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ patternIntensity: "bold" });
});
it("rolls back and warns when the save fails", async () => {
  fetchMock.mockResolvedValue({ ok: false });
  renderAuth({ patternIntensity: "soft" });
  await openMenu();
  await userEvent.click(screen.getByText("Nền phẳng"));
  await waitFor(() => expect(snackbar.error).toHaveBeenCalled());
  expect(setPatternIntensity).toHaveBeenLastCalledWith("soft");
});
it("keeps the divider before sign-out", async () => {
  /* D-357 finding 6 */
});
```

- [ ] **Step 2: Run tests, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run tests, expect PASS.**
- [ ] **Step 5:** `npm run test:features` (khoá i18n vi/en song song) — expect PASS.
- [ ] **Step 6: Commit** — `feat(header): add the background-pattern intensity control`

---

### Task 8: Nghiệm thu trên trình duyệt thật + đủ 4 vai + khách

**Files:** không sửa code trừ khi phát hiện lỗi.

jsdom **không tính layout** — mọi thứ ở Task 3 xanh mà mắt vẫn có thể thấy hỏng. Đây là task
chứng minh, không phải task code.

- [ ] **Step 1:** `npm run dev`, mở trình duyệt thật.
- [ ] **Step 2 — hoa văn có thật:** `getComputedStyle(document.body, "::before").backgroundImage`
      **khác** `"none"`, và `opacity` = `0.55`.
- [ ] **Step 3 — đổi skin là đổi hoa văn:** chọn lần lượt 5 bộ, chốt chuỗi `background-image` đổi
      theo (đây là bằng chứng "suy từ ramp" chạy thật, không chỉ trong unit test).
- [ ] **Step 4 — "Nền phẳng" tắt thật:** chọn Nền phẳng ⇒ `opacity` = `0`; tải lại trang ⇒ **vẫn**
      `0` (chứng minh đã lưu, không phải state tạm).
- [ ] **Step 5 — không lên giấy:** mở một bài học; nền thân bài (`background.paper`) **phẳng**,
      không có hoa văn. Mở một đề kiểm tra: cũng phẳng.
- [ ] **Step 6 — nền khoá học thắng (spec §7.4 ranh giới 4):** mở một khoá **có** `bgImage`/`bgColor`
      ⇒ hoa văn theme **không** nhìn thấy trong vùng đó. Nếu thấy lộ ⇒ **dừng, sửa, thêm test.**
- [ ] **Step 7 — khách chưa đăng nhập:** mở ẩn danh ⇒ hoa văn của brand host, độ đậm mặc định, và
      **không** có mục chọn trong header (menu tài khoản chỉ có khi đã đăng nhập) — không lỗi JS.
- [ ] **Step 8 — 4 vai:** student / teacher-owner / co-teacher ACCEPTED / admin đều chọn được và
      lưu được (không vai nào bị cổng chặn — D-356 A1 đã gỡ gate).
- [ ] **Step 9 — cuộn:** hoa văn **đứng yên** khi cuộn (fixed), không bị cắt ở cuối trang dài.
- [ ] **Step 10:** Ghi lại từng số đo vào phần "Nghiệm thu" của Decision Log entry ở Task 9.

---

### Task 9: Đóng gói — suite đầy đủ, build, docs, Decision Log

- [ ] **Step 1:** `npm test` (~350s) — expect xanh, **so với mốc 656 file / 7388 test** trên master.
- [ ] **Step 2:** `rm -rf .next && npm run build` — expect xanh.
- [ ] **Step 3:** `npm run lint` — expect **đúng 9 lỗi nợ cũ** ở `src/components/icons/*.js`,
      không thêm lỗi mới.
- [ ] **Step 4:** `npx prettier --write` **chỉ** trên các file đã sửa.
- [ ] **Step 5:** Cập nhật spec `2026-08-09-landing-header-pricing-theme-design.md` §7 với những gì
      thi hành **khác** thiết kế (nếu có), đúng kỷ luật "docs không lệch code".
- [ ] **Step 6:** Thêm entry `D-360` vào **cuối** `DECISIONS[]` trong `docs/changelogs.html` bằng
      `Edit` phần đuôi `];` (KHÔNG đọc cả file), tags `["Design","Frontend","Model"]`, `notes` ghi
      số đo thật ở Task 8 — **không ghi số ước lượng** (bài học D-357).
- [ ] **Step 7: Commit + merge vào master.**
