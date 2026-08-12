# Đ-7 — Hợp nhất nhãn trường & tên khả truy cập — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: dùng `superpowers:executing-plans` (Inline
> Execution). **KHÔNG dùng `superpowers:subagent-driven-development`** — `CLAUDE.md` cấm rõ:
> subagent bắt đầu từ ngữ cảnh trắng nên nó sẽ bịa code và bỏ sót nhánh vai. Các bước dùng
> checkbox (`- [ ]`) để theo dõi.

**Goal:** Mọi ô nhập liệu trong app có **tên khả truy cập** và **`id`**, đi qua đúng **2** idiom
nhãn thay vì 4, để luật báo lỗi form 3 tầng (D-317/318) chạy được ở tầng 1.

**Architecture:** Input _labelable_ nhận nhãn qua `ModernTextField label + labelPlacement="above"`
(`<label htmlFor>` + `useId`). Nhóm _phi-labelable_ bọc trong `ModernField` (`aria-labelledby` trên
`role="group"`). `FieldLabel` bị xoá. `subtitle2` được khai vào thang skin để nhãn `/teach` giữ
nguyên hình. Ba shared component được vá bug và nhận prop `hint`.

**Tech Stack:** Next.js 16 App Router · React 19 · MUI 9 + Emotion · TypeScript · Vitest
(project `unit` = node, `dom` = jsdom) · Testing Library.

**Spec:** `docs/superpowers/specs/2026-08-12-field-label-a11y-design.md`

## Global Constraints

- **KHÔNG BỊA CODE.** Mỗi site phải `Read` trước khi sửa. `file:line` trong plan này đo ngày
  2026-08-12; lệch thì **tin code** và nói ra chỗ lệch.
- **Nhánh:** `feat/field-labels-a11y` (đã tạo từ `master` @ `bf3fcb1f`). `git branch --show-current`
  **ngay trước mỗi commit**. Không bao giờ commit lên `master` hay `deploy/*`.
- **Commit:** tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, **KHÔNG** trailer `Co-Authored-By`.
  Message nhiều dòng dùng `git commit -F -` với heredoc.
- **Prettier:** `npx prettier --write` **chỉ trên file vừa sửa**. **KHÔNG** `npm run format`.
  **KHÔNG** chạy prettier lên `docs/changelogs.html` (D-381).
- **Test:** bug fix ⇒ test **ĐỎ TRƯỚC**, phải thấy đỏ rồi mới sửa. Không hạ
  `coverage-baseline.json` hay floor trong `vitest.config.ts`.
- **Vị trí test:** `src/**/*.test.ts` → project `unit`; `src/{components,app,contexts,hooks,themes}/**/*.test.tsx`
  → project `dom`. Khớp không project nào ⇒ **im lặng không chạy**.
- **i18n:** mọi chuỗi người dùng thấy khai ở **cả** `src/i18n/messages/vi.ts` **và**
  `src/i18n/messages/en.ts`.
- **Không hardcode màu/cỡ.** Lấy từ `theme.palette.*` / `theme.typography.*` / `var(--lh-*)`.
  Không thêm dark mode. Không `color-mix()`.
- **Không thêm prop mới ngoài 3 prop đã được owner duyệt** (`hint` ×3, `labelVariant`). Cần thêm
  gì khác ⇒ **dừng, hỏi owner**.
- **`next-env.d.ts` tự lật** giữa `./.next/types/routes.d.ts` và `./.next/dev/types/routes.d.ts`
  tuỳ lần cuối chạy `next dev` hay `next build`. **`git checkout -- next-env.d.ts` trước mỗi
  commit** nếu nó hiện ra trong `git status`.
- **`design-review.local/` bị `.gitignore` chặn** và làm `npm run lint` báo ~191 lỗi **trong đó**.
  Đọc lint bằng `... | grep -E '^D:' | grep -v design-review.local` — phải ra **0 file**.
- **Bẫy heredoc:** `<<'EOF'` trong môi trường này **ăn mất một dấu `\`** ⇒ `"\\b"` thành ký tự
  backspace. Không dùng escape regex trong heredoc script.
- **Bẫy `/tmp`:** Node giải `/tmp/x` thành `D:\tmp\x`. Dùng đường dẫn trong repo.

---

## File Structure

**Sửa (shared component / hạ tầng):**

| File                                            | Trách nhiệm sau đợt này                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------------------ |
| `src/styles/theme.ts`                           | thêm `subtitle2` vào `TypographyConfig` (`:20-41`) + `buildTypography` (`:57`) |
| `src/components/ModernTextField/index.tsx`      | + `hint`, + `labelVariant`; nhãn `above` dùng `subtitle2`                      |
| `src/components/ModernField/index.tsx`          | vá `htmlFor`→`aria-labelledby`; + `hint`                                       |
| `src/components/ModernDateTimePicker/index.tsx` | + `aria-labelledby` trên trigger; + `hint`                                     |
| `src/components/Auth/AuthTextField.tsx`         | + `labelVariant="compact"` giữ look D-328                                      |
| `src/components/ModernFormDrawer/index.tsx`     | **xoá** `FieldLabel` (cuối Pha 1)                                              |

**Sửa (call site):** 6 file Pha 1 · 2 file Pha 2 · 22 file Pha 3 · ~15 file Pha 4 —
danh sách đầy đủ trong từng task.

**Tạo:**

| File                                        | Trách nhiệm                                      |
| ------------------------------------------- | ------------------------------------------------ |
| `src/components/ModernField/index.test.tsx` | _(sửa)_ thêm test liên kết nhãn                  |
| `scripts/check-input-labels.ts`             | cổng chống hồi quy — quét source tìm ô thiếu tên |
| `scripts/check-input-labels.test.ts`        | test của chính cổng đó (project `unit`)          |

---

## Task 1: Xác minh môi trường + tài khoản dev

Không sửa code. Mục đích: chứng minh kế hoạch kiểm-bằng-mắt của Pha 2/4 khả thi **trước** khi
tiêu công vào nó. Owner đã cấp tài khoản giáo viên (ultra) và học sinh trong phiên.

**Files:** không sửa file nào.

- [ ] **Step 1: Chốt mốc xanh của test suite**

```bash
git branch --show-current   # phải là feat/field-labels-a11y
npx vitest run 2>&1 | tail -20
```

Kỳ vọng: **0 fail** (mốc đỏ của repo là 0). Ngoại lệ đã biết: save-flow flaky ở
`QuizEditor.test.tsx` / `CourseEditor.test.tsx` — nếu chỉ 2 file đó đỏ thì chạy lại riêng chúng
để xác nhận là flaky, **đừng** đổ cho nhánh này. Ghi lại con số `passed` để so ở cuối mỗi pha.

- [ ] **Step 2: Dựng dev server**

```bash
npm run dev
```

Chạy nền. Đợi tới khi log in ra `Ready`. Nếu nó fail vì thiếu `.env.local` ⇒ **dừng, hỏi owner**,
đừng tự tạo env.

- [ ] **Step 3: Đăng nhập bằng tài khoản giáo viên và chụp một trang `/teach`**

Dùng công cụ trình duyệt: mở `/login`, đăng nhập tài khoản giáo viên owner đã cấp, vào một khoá
học, mở drawer _Chi tiết khoá học_ (`CourseEditor`). **Chụp màn hình.**

Đây là **ảnh TRƯỚC** của Pha 1 — dùng để chứng minh 49 nhãn `/teach` không đổi hình. Lưu vào
`design-review.local/` (đã gitignore). **Credentials không được ghi vào file nào trong repo.**

- [ ] **Step 4: Nếu bước 3 không làm được**

Báo owner ngay, nói rõ chặn ở đâu (login fail / không có công cụ trình duyệt / server không lên).
**Không** báo "xong" cho các pha đổi hình khi chưa có ảnh. `curl` 200 **không** chứng minh trang
nhìn được.

- [ ] **Step 5: Không commit** (task này không sinh diff)

---

## Task 2: Khai `subtitle2` vào thang skin

**Files:**

- Modify: `src/styles/theme.ts` (type `TypographyConfig` `:20-41`; `buildTypography` `:57-176`)
- Test: `src/styles/theme.test.ts` _(sửa — project `unit`)_

**Interfaces:**

- Produces: `appTheme.typography.subtitle2` = `{ fontFamily, fontSize: "0.875rem", fontWeight: 600, lineHeight: 1.5 }`.
  Task 3/4 dựa vào `subtitle2` để nhãn `above` giữ 14px.

- [ ] **Step 1: Viết test thất bại**

Thêm vào `src/styles/theme.test.ts`:

```ts
it("declares subtitle2 on the skin scale (14px/600) — FieldLabel's variant must not fall back to MUI defaults", () => {
  const t = createThemeSkin("nha-nho");
  expect(t.typography.subtitle2).toMatchObject({
    fontSize: "0.875rem",
    fontWeight: 600,
    lineHeight: 1.5,
  });
  // Cùng họ chữ với body của skin, không phải Roboto.
  expect(t.typography.subtitle2.fontFamily).toBe(t.typography.body2.fontFamily);
});
```

Nếu `createThemeSkin` chưa được import trong file test đó thì `Read` file trước rồi dùng đúng
API nó đang dùng (đừng đoán tên hàm).

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run --project unit src/styles/theme.test.ts -t "subtitle2"
```

Kỳ vọng ĐỎ: `fontWeight` thật là `500`, `lineHeight` là `1.57`, `letterSpacing` `0.00714em`
(default MUI cho Roboto). Nếu nó **xanh ngay** ⇒ dừng: nghĩa là `subtitle2` đã được khai ở đâu
khác và tiền đề của spec sai — báo owner.

- [ ] **Step 3: Thêm vào type**

Trong `interface TypographyConfig` (sau `subtitle1: TypographyVariant;` ở `:35`):

```ts
subtitle2: TypographyVariant;
```

- [ ] **Step 4: Thêm vào `buildTypography`**

Ngay sau khối `subtitle1` (`:134-139`):

```ts
    // Nhãn trường. subtitle2 là bậc "nhãn" của thang: 26/39 chỗ dùng variant này
    // đã tự cưỡng chế fontWeight 600 bằng sx, nên 600 là ý định thật của
    // codebase — khai ở đây để 13 chỗ lạc nhịp hội tụ về. Không khai
    // letterSpacing: default MUI (0.00714em) tính cho Roboto, không cho
    // Be Vietnam Pro / Nunito.
    subtitle2: {
      fontFamily: body,
      fontSize: "0.875rem", // 14px
      fontWeight: 600,
      lineHeight: 1.5,
    },
```

- [ ] **Step 5: Chạy để thấy XANH**

```bash
npx vitest run --project unit src/styles/theme.test.ts
```

- [ ] **Step 6: Chạy full suite — đây là thay đổi lan 39 chỗ**

```bash
npx vitest run 2>&1 | tail -20
```

Kỳ vọng: cùng số `passed` như Task 1 Step 1. Nếu có test đỏ vì đọc `fontWeight`/`lineHeight` của
`subtitle2`, **đừng nới test** — đọc nó, xác định nó đang chốt hành vi cũ hay đang chốt một hành
vi thật, rồi báo trong tin nhắn checkpoint.

- [ ] **Step 7: Commit**

```bash
git branch --show-current
npx prettier --write src/styles/theme.ts src/styles/theme.test.ts
git add src/styles/theme.ts src/styles/theme.test.ts
git commit -F - <<'MSG'
feat(styles): khai subtitle2 vào thang skin (14px/600) — Đ-7 pha 0

FieldLabel dùng variant="subtitle2" từ trước nhưng buildTypography chưa
khai nó (chỉ có subtitle1 ở :134) ⇒ nó rơi về default MUI: 500/1.57/
letterSpacing .00714em tính cho Roboto.

Chọn 600 vì 26/39 chỗ dùng variant này đã tự cưỡng chế fontWeight 600
bằng sx ⇒ 600 là ý định thật. Hệ quả đo được: 13 chỗ đổi 500→600,
38 chỗ leading 1.57→1.5, 37 chỗ bỏ letterSpacing.
MSG
```

---

## Task 3: `ModernTextField` — prop `hint` + `labelVariant`

**Files:**

- Modify: `src/components/ModernTextField/index.tsx` (`:20-33` props, `:50-96` thân)
- Modify: `src/components/Auth/AuthTextField.tsx:15-18`
- Test: `src/components/ModernTextField/index.test.tsx` _(sửa — project `dom`)_

**Interfaces:**

- Consumes: `subtitle2` từ Task 2.
- Produces:
  - `ModernTextFieldProps.hint?: string`
  - `ModernTextFieldProps.labelVariant?: "field" | "compact"` — default `"field"`
  - `"field"` ⇒ nhãn `variant="subtitle2"`, `color: "text.primary"`
  - `"compact"` ⇒ nhãn `variant="caption"`, `fontWeight: 500`, `color: "text.secondary"` (look cũ)
  - Task 7–12, 14, 16 truyền `label` + `hint` + `labelPlacement="above"` vào đây.

- [ ] **Step 1: Viết test thất bại**

Thêm vào `src/components/ModernTextField/index.test.tsx`:

```tsx
describe('labelPlacement="above" — nhãn thật, tooltip, và hai biến thể', () => {
  it("nối nhãn với ô kể cả khi caller không truyền id", () => {
    renderWithProviders(<ModernTextField labelPlacement="above" label="Điểm tối đa" />);
    expect(screen.getByLabelText("Điểm tối đa")).toBeInstanceOf(HTMLInputElement);
  });

  it("dùng id của caller khi có, để luật lỗi form focus được đúng ô", () => {
    renderWithProviders(<ModernTextField labelPlacement="above" label="Slug" id="course-slug" />);
    expect(screen.getByLabelText("Slug")).toHaveAttribute("id", "course-slug");
  });

  it("hint render một tooltip cạnh nhãn, và tooltip KHÔNG chiếm tên của ô", () => {
    renderWithProviders(
      <ModernTextField labelPlacement="above" label="Slug" hint="Chỉ chữ thường và dấu gạch" />,
    );
    // Tooltip là một IconButton riêng, tên nó là nhãn của trường (khuôn cũ của FieldLabel).
    expect(screen.getByRole("button", { name: "Slug" })).toBeInTheDocument();
    // Ô vẫn tìm được bằng nhãn — tooltip không phá liên kết.
    expect(screen.getByLabelText("Slug")).toBeInstanceOf(HTMLInputElement);
  });

  it('labelVariant mặc định là "field" (subtitle2 14px/600)', () => {
    renderWithProviders(<ModernTextField labelPlacement="above" label="Tiêu đề" />);
    const label = screen.getByText("Tiêu đề");
    expect(getComputedStyle(label).fontSize).toBe("0.875rem");
    expect(getComputedStyle(label).fontWeight).toBe("600");
  });

  it('labelVariant="compact" giữ look 13px/500 của bề mặt auth (D-328)', () => {
    renderWithProviders(
      <ModernTextField labelPlacement="above" labelVariant="compact" label="Email" />,
    );
    const label = screen.getByText("Email");
    expect(getComputedStyle(label).fontSize).toBe("0.8125rem");
    expect(getComputedStyle(label).fontWeight).toBe("500");
  });

  it("hint bị bỏ qua khi labelPlacement là floating (không có nhãn tĩnh để đứng cạnh)", () => {
    renderWithProviders(<ModernTextField label="Tiêu đề" hint="đừng hiện" />);
    expect(screen.queryByRole("button", { name: "Tiêu đề" })).not.toBeInTheDocument();
  });
});
```

**Bẫy đã biết (memory `test-green-traps-i18n-key-and-sx-style`):** `el.style` **luôn rỗng** với
`sx` — phải `getComputedStyle`. jsdom **có** áp rule class Emotion.

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run --project dom src/components/ModernTextField/index.test.tsx
```

Kỳ vọng ĐỎ ở: test `hint` (không có prop ⇒ không có tooltip), test `labelVariant` (không có prop
⇒ TS/runtime), và test `"field"` (nhãn hiện là `caption` 13px/500 ⇒ `fontSize` ra `0.8125rem`).
Hai test đầu (`getByLabelText`) có thể **xanh sẵn** — đúng như đã đo, đó là cơ chế đang hoạt động;
giữ chúng làm chốt hồi quy.

- [ ] **Step 3: Thêm prop vào interface**

Trong `ModernTextFieldProps` (sau `labelPlacement` `:32`):

```ts
  /**
   * Tooltip giải thích, đứng cạnh nhãn tĩnh. Chỉ có tác dụng với
   * labelPlacement="above" — không có nhãn tĩnh thì không có chỗ để đứng.
   * Thay cho prop `hint` của FieldLabel (đã xoá, Đ-7).
   */
  hint?: string;
  /**
   * Hình của nhãn tĩnh. "field" (mặc định) = subtitle2 14px/600/text.primary,
   * bậc nhãn trường của thang skin. "compact" = 13px/500/text.secondary, giữ
   * đúng look bề mặt auth D-328 (AuthTextField truyền giá trị này).
   */
  labelVariant?: ModernTextFieldLabelVariant;
```

Và thêm type cạnh `ModernTextFieldLabelPlacement` (`:18`):

```ts
/** Hình của nhãn tĩnh khi labelPlacement="above". */
export type ModernTextFieldLabelVariant = "field" | "compact";
```

- [ ] **Step 4: Sửa thân component**

Trong chữ ký hàm (`:50-59`), thêm vào danh sách destructure — **trước** `...props`, để `hint` và
`labelVariant` **không** rơi xuống `<TextField>` (nếu rơi xuống, React cảnh báo unknown DOM prop):

```ts
  hint,
  labelVariant = "field",
```

Thay `withLabelAbove` (`:71-96`) bằng:

```tsx
const labelSx =
  labelVariant === "compact"
    ? { fontWeight: 500, color: props.error ? "error.main" : "text.secondary" }
    : { color: props.error ? "error.main" : "text.primary" };

const withLabelAbove = (field: React.ReactElement) =>
  above ? (
    <Box sx={{ width: props.fullWidth ? "100%" : undefined }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, mb: 0.75 }}>
        <Typography
          component="label"
          htmlFor={fieldId}
          variant={labelVariant === "compact" ? "caption" : "subtitle2"}
          sx={{ display: "block", ...labelSx }}
        >
          {captionLabel}
          {props.required ? (
            <Box component="span" aria-hidden sx={{ ml: 0.25, color: "error.main" }}>
              *
            </Box>
          ) : null}
        </Typography>
        {hint ? (
          <ModernHelpTooltip
            title={hint}
            variant="info"
            bare
            ariaLabel={typeof captionLabel === "string" ? captionLabel : undefined}
          />
        ) : null}
      </Box>
      {field}
    </Box>
  ) : (
    field
  );
```

Thêm import:

```ts
import ModernHelpTooltip from "@/components/ModernHelpTooltip";
```

**Lưu ý về `mb`:** `mb: 0.75` chuyển từ `Typography` lên hàng bọc — nếu để trên `Typography`
trong một flex row thì khoảng dưới nhãn và tooltip lệch nhau.

**Lưu ý `ariaLabel`:** `ModernHelpTooltip` có default `ariaLabel = "More information"`
(`ModernHelpTooltip/index.tsx:75`) — **chuỗi tiếng Anh cứng**. Truyền `undefined` khi `label`
không phải string sẽ để nó rơi về default đó. Đây là **nợ i18n có sẵn của
`ModernHelpTooltip`, không phải do task này tạo ra** — ghi vào tin nhắn checkpoint, **không sửa**
ở task này (sửa nó là đổi một shared component ngoài phạm vi đã duyệt).

- [ ] **Step 5: Cập nhật JSDoc của component**

Sửa đoạn `:44-48` cho khỏi lệch code: nhãn `above` giờ là `subtitle2` (hoặc `caption` khi
`compact`), và có thể kèm `hint`.

- [ ] **Step 6: `AuthTextField` giữ look D-328**

`src/components/Auth/AuthTextField.tsx`, thêm ngay dưới `labelPlacement="above"` (`:16`):

```tsx
labelVariant = "compact";
```

**Đặt TRƯỚC `{...props}`** (giống `labelPlacement`/`fullWidth` hiện tại) để call site vẫn đè
được nếu cần.

- [ ] **Step 7: Chạy để thấy XANH**

```bash
npx vitest run --project dom src/components/ModernTextField/index.test.tsx src/components/Auth
```

- [ ] **Step 8: Chứng minh test có thể ĐỎ (chống xanh-rỗng)**

Tạm đổi `labelVariant = "field"` thành `= "compact"` trong default → chạy lại → **phải thấy** test
`labelVariant mặc định là "field"` ĐỎ. Hoàn nguyên. Đây là bước bắt buộc theo memory
`assertions-that-can-never-fail`.

- [ ] **Step 9: Commit**

```bash
git branch --show-current
git checkout -- next-env.d.ts 2>/dev/null || true
npx prettier --write src/components/ModernTextField/index.tsx src/components/ModernTextField/index.test.tsx src/components/Auth/AuthTextField.tsx
git add src/components/ModernTextField src/components/Auth/AuthTextField.tsx
git commit -F - <<'MSG'
feat(ModernTextField): prop hint + labelVariant cho nhãn tĩnh — Đ-7 pha 0

hint thay prop cùng tên của FieldLabel (20/49 chỗ đang dùng); không dồn
được vào helperText vì helperText là kênh của tầng 1 báo lỗi (D-317/318).

labelVariant buộc phải là prop, không làm được bằng sx: withLabelAbove
đưa sx của caller xuống <TextField> bên trong, Box bọc và Typography nhãn
không nhận style nào từ caller.

AuthTextField truyền labelVariant="compact" để bề mặt auth D-328 giữ
nguyên 13px/500/text.secondary.
MSG
```

---

## Task 4: `ModernField` — vá liên kết nhãn (BUG, đỏ trước) + prop `hint`

**Files:**

- Modify: `src/components/ModernField/index.tsx` (`:6-15` props, `:40-60` thân)
- Test: `src/components/ModernField/index.test.tsx` _(sửa — project `dom`)_

**Interfaces:**

- Produces: `ModernFieldProps.hint?: string`. Group nhận tên qua `aria-labelledby`, tìm được bằng
  `getByRole("group", { name })`. Task 7–12, 16 bọc nhóm bằng component này.

- [ ] **Step 1: Viết test thất bại (BUG — phải thấy đỏ trước)**

Thêm vào `src/components/ModernField/index.test.tsx`:

```tsx
it("nối nhãn với group bằng aria-labelledby — <label htmlFor> trỏ vào div là vô hiệu", () => {
  renderWithProviders(
    <ModernField id="submission-types" label="Kiểu bài nộp">
      <button type="button">Tệp</button>
    </ModernField>,
  );
  expect(screen.getByRole("group", { name: "Kiểu bài nộp" })).toBeInTheDocument();
});

it("không phát aria-labelledby khi không có nhãn", () => {
  renderWithProviders(
    <ModernField id="bare">
      <button type="button">chip</button>
    </ModernField>,
  );
  expect(screen.getByRole("group")).not.toHaveAttribute("aria-labelledby");
});

it("hint render tooltip cạnh nhãn mà không chiếm tên của group", () => {
  renderWithProviders(
    <ModernField id="visibility" label="Hiển thị" hint="Ai xem được khoá học">
      <button type="button">Công khai</button>
    </ModernField>,
  );
  expect(screen.getByRole("button", { name: "Hiển thị" })).toBeInTheDocument();
  expect(screen.getByRole("group", { name: "Hiển thị" })).toBeInTheDocument();
});

it("vẫn nối helperText bằng aria-describedby (không hồi quy D-317/318)", () => {
  renderWithProviders(
    <ModernField id="plans" label="Gói" error helperText="Chọn ít nhất một gói">
      <button type="button">chip</button>
    </ModernField>,
  );
  const group = screen.getByRole("group", { name: "Gói" });
  expect(group).toHaveAttribute("aria-describedby", "plans-helper-text");
  expect(group).toHaveAttribute("aria-invalid", "true");
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ — và ĐỌC lỗi**

```bash
npx vitest run --project dom src/components/ModernField/index.test.tsx
```

Kỳ vọng ĐỎ ở test 1 và 3 với thông điệp
`Unable to find an accessible element with the role "group" and name "Kiểu bài nộp"`.
Đây chính là bug đã đo bằng probe (spec §1.4). **Nếu nó xanh ngay ⇒ dừng và báo owner**: nghĩa là
probe của spec sai và toàn bộ §1.4 phải viết lại.

- [ ] **Step 3: Sửa props**

Trong `ModernFieldProps` (`:6-15`), thêm sau `label`:

```ts
  /** Tooltip giải thích, đứng cạnh nhãn. Thay prop cùng tên của FieldLabel (Đ-7). */
  hint?: string;
```

- [ ] **Step 4: Sửa thân — `aria-labelledby`, không `htmlFor`**

Destructure thêm `hint`. Rồi thay khối `:40-60`:

```tsx
const labelId = id ? `${id}-label` : undefined;
const hasLabel = label != null && label !== "";

return (
  <Box
    sx={[
      { display: "flex", flexDirection: "column", gap: 0.5 },
      ...(Array.isArray(sx) ? sx : [sx]),
    ]}
  >
    {hasLabel && (
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
        {/* KHÔNG dùng <label htmlFor>: mục tiêu là <div role="group">, mà
              theo HTML một label chỉ nối được với *labelable element*. Đo
              được: getByLabelText NÉM lỗi kèm dẫn chiếu spec, và
              getByRole("group",{name}) không khớp. aria-labelledby là cách
              duy nhất đặt tên cho một group. */}
        <Typography
          component="span"
          id={labelId}
          variant="subtitle2"
          sx={{ color: error ? "error.main" : "text.primary" }}
        >
          {label}
          {required ? (
            <Box component="span" aria-hidden sx={{ ml: 0.25 }}>
              *
            </Box>
          ) : null}
        </Typography>
        {hint ? (
          <ModernHelpTooltip
            title={hint}
            variant="info"
            bare
            ariaLabel={typeof label === "string" ? label : undefined}
          />
        ) : null}
      </Box>
    )}
    <Box
      id={id}
      role="group"
      aria-labelledby={hasLabel ? labelId : undefined}
      aria-invalid={error || undefined}
      aria-describedby={helperId}
    >
      {children}
    </Box>
    {helperText != null && helperText !== "" && (
      <FormHelperText id={helperId} error={error} sx={{ mx: 0, mt: 0 }}>
        {helperText}
      </FormHelperText>
    )}
  </Box>
);
```

Thêm import `ModernHelpTooltip`.

**Ba thay đổi hình có chủ đích ở 6 call site hiện có** (spec §2.4): `caption`→`subtitle2`
(13→14px), `fontWeight` 600 → 600 của `subtitle2` (không đổi), `text.secondary`→`text.primary`.

**Edge case phải nghĩ tới:** `id` là **optional**. Không có `id` ⇒ không có `labelId` ⇒
`aria-labelledby` không phát ⇒ group **vẫn không có tên**. Đó là lý do JSDoc của `id` đã ghi
"required for aria-describedby" — giờ nó cũng required cho tên. **Mọi call site ở Task 7–12, 16
phải truyền `id`.** Cổng ở Task 17 không bắt được ca này (nó chỉ soi input) — ghi vào tin nhắn
checkpoint như rủi ro còn mở.

- [ ] **Step 5: Cập nhật JSDoc**

`:7` — `id` giờ cần cho **cả** `aria-describedby` **và** `aria-labelledby`. `:17-21` — nói rõ
group được đặt tên bằng `aria-labelledby`, không phải `<label htmlFor>`, kèm lý do.

- [ ] **Step 6: Chạy để thấy XANH**

```bash
npx vitest run --project dom src/components/ModernField/index.test.tsx
```

- [ ] **Step 7: Full suite (6 call site hiện có đổi hình)**

```bash
npx vitest run 2>&1 | tail -20
```

- [ ] **Step 8: Commit**

```bash
git branch --show-current
git checkout -- next-env.d.ts 2>/dev/null || true
npx prettier --write src/components/ModernField/index.tsx src/components/ModernField/index.test.tsx
git add src/components/ModernField
git commit -F - <<'MSG'
fix(ModernField): nhãn group nối bằng aria-labelledby, không htmlFor — Đ-7

BUG đo bằng probe test, không suy: htmlFor trỏ vào <Box id role="group">,
tức vào một div. Theo HTML, label chỉ nối được với labelable element.
getByLabelText NÉM lỗi kèm dẫn chiếu spec whatwg, và
getByRole("group",{name}) KHÔNG khớp ⇒ nhãn của component mà CLAUDE.md
chỉ định cho field phi-input thật ra chưa bao giờ nối.

Test cũ chỉ dùng getByText nên không bao giờ đỏ được. Test mới thấy ĐỎ
trước khi sửa.

Kèm prop hint (thay prop cùng tên của FieldLabel) và đổi nhãn sang
subtitle2/text.primary cho khớp bậc nhãn trường (6 call site đổi hình).
MSG
```

---

## Task 5: `ModernDateTimePicker` — tên khả truy cập ổn định + prop `hint`

**Files:**

- Modify: `src/components/ModernDateTimePicker/index.tsx` (`:49-60` props, `:755-823` trigger+nhãn)
- Test: `src/components/ModernDateTimePicker/index.test.tsx` _(sửa — project `dom`)_

**Interfaces:**

- Produces: `ModernDateTimePickerProps.hint?: string`; trigger `role="button"` có
  `aria-labelledby` trỏ span nhãn khi có `label` ⇒ `getByRole("button", { name: <label> })` khớp
  **chính xác**.

**Bằng chứng đã đo (đừng đo lại):** hiện tên khả truy cập của trigger là
`"Pick date & timeDue at"` — placeholder **dính liền** nhãn, và nó **đổi theo giá trị**.
`getByRole("button",{name:"Due at"})` NO MATCH; `{name:/Due at/}` MATCHED. Cả **5** file test ở
call site đều `vi.mock` component này, và `index.test.tsx` **không truyền `label`** ở test nào ⇒
bản vá này làm đỏ **0** test có sẵn.

- [ ] **Step 1: Viết test thất bại**

Thêm vào `src/components/ModernDateTimePicker/index.test.tsx`:

```tsx
it("tên khả truy cập của trigger là NHÃN, không phải giá trị dính nhãn", () => {
  renderWithProviders(<ModernDateTimePicker mode="datetime" label="Hạn nộp" id="due-at" />);
  expect(screen.getByRole("button", { name: "Hạn nộp" })).toBeInTheDocument();
});

it("tên KHÔNG đổi khi có giá trị — trước khi vá, nó là giá trị + nhãn", () => {
  renderWithProviders(
    <ModernDateTimePicker
      mode="datetime"
      label="Hạn nộp"
      id="due-at"
      value={new Date(2026, 7, 12, 9, 0)}
    />,
  );
  expect(screen.getByRole("button", { name: "Hạn nộp" })).toBeInTheDocument();
});

it("không có label ⇒ giữ name-from-content (placeholder), không phát aria-labelledby", () => {
  renderWithProviders(<ModernDateTimePicker mode="datetime" />);
  const trigger = screen.getByRole("button", { name: /pick date & time/i });
  expect(trigger).not.toHaveAttribute("aria-labelledby");
});

it("hint render tooltip mà không chiếm tên của trigger", () => {
  renderWithProviders(
    <ModernDateTimePicker mode="date" label="Ngày mở" id="opens-at" hint="Trước hạn nộp" />,
  );
  expect(screen.getByRole("button", { name: "Ngày mở" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Ngày mở", selector: "button" })).toBeTruthy();
});
```

**Chú ý:** test 4 có hai `role="button"` cùng tên `"Ngày mở"` (trigger là `div[role=button]`,
tooltip là `<button>`). `getByRole` sẽ ném _multiple elements_. **Trước khi viết, chạy một probe
để xem thật sự có mấy element** rồi dùng `getAllByRole` + assert độ dài, hoặc đặt `ariaLabel`
khác cho tooltip. **Đừng đoán** — đây đúng khuôn bẫy "nhắm sai node là xanh giả".

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run --project dom src/components/ModernDateTimePicker/index.test.tsx
```

Kỳ vọng ĐỎ ở test 1, 2, 4 (`name: "Hạn nộp"` không khớp vì tên thật là
`"Pick date & timeHạn nộp"`). Test 3 xanh sẵn — nó là chốt hồi quy cho 21 test không-label.

- [ ] **Step 3: Thêm prop `hint`**

Trong `ModernDateTimePickerProps` (sau `label` `:53`):

```ts
  /** Tooltip giải thích, đứng cạnh nhãn. Chỉ hiện khi có `label`. */
  hint?: string;
```

Destructure `hint` trong chữ ký hàm (`:314-320`).

- [ ] **Step 4: Đặt id cho span nhãn + `aria-labelledby` trên trigger**

Ngay trước `return` (cạnh `const helperId` `:339`):

```ts
// Trigger là <Box role="button"> và span nhãn là con của nó ⇒ mặc định tên
// khả truy cập tính theo name-from-content, tức là GIÁ TRỊ dính liền NHÃN
// ("12/08/2026Hạn nộp") và đổi mỗi lần đổi giá trị. aria-labelledby ghim tên
// về đúng nhãn. Chỉ phát khi có label — không có label thì name-from-content
// (placeholder) vẫn là hành vi mong muốn.
const labelId = label && id ? `${id}-label` : undefined;
```

Trên `<Box ... role="button">` (`:757-762`), thêm:

```tsx
        aria-labelledby={labelId}
```

Trên `<Typography component="span">` nhãn (`:806`), thêm `id={labelId}`.

- [ ] **Step 5: Render `hint`**

`hint` **không được** đặt trong trigger — mọi thứ trong đó thành phần của tên, và một
`IconButton` lồng trong `role="button"` là nút trong nút. Đặt nó **ngoài** trigger, cạnh
`helperText`. `Read` vùng `:750-835` rồi bọc trigger + tooltip trong một hàng flex, tooltip nằm
**sau** trigger. Nếu layout hiện tại không cho phép mà **không** đổi hình ⇒ **dừng, hỏi owner**
thay vì tự đổi layout của một shared component.

- [ ] **Step 6: Xử lý `labelId` khi thiếu `id`**

`label` có mà `id` không ⇒ `labelId` là `undefined` ⇒ tên lại về giá trị-dính-nhãn. **9 site hiện
có đều không truyền `id`** (đã đo: `co id= : 0`). Vậy phải sinh id nội bộ:

```ts
const generatedId = useId();
const fieldId = id ?? generatedId;
const labelId = label ? `${fieldId}-label` : undefined;
```

rồi dùng `fieldId` cho `id` của trigger và `helperId`. **`Read` lại `:338-341` trước khi sửa** —
`helperId` hiện phụ thuộc `id`, đổi nó có thể làm đỏ test `useFormErrors.test.tsx`. Chạy
`npx vitest run --project dom src/hooks/useFormErrors.test.tsx` **ngay sau bước này**.

- [ ] **Step 7: Chạy để thấy XANH**

```bash
npx vitest run --project dom src/components/ModernDateTimePicker/index.test.tsx src/hooks/useFormErrors.test.tsx
```

- [ ] **Step 8: Full suite**

```bash
npx vitest run 2>&1 | tail -20
```

- [ ] **Step 9: Commit**

```bash
git branch --show-current
git checkout -- next-env.d.ts 2>/dev/null || true
npx prettier --write src/components/ModernDateTimePicker/index.tsx src/components/ModernDateTimePicker/index.test.tsx
git add src/components/ModernDateTimePicker
git commit -F - <<'MSG'
fix(ModernDateTimePicker): tên khả truy cập là nhãn, không phải giá trị — Đ-7

Đo bằng probe: span nhãn là CON của trigger role="button" nên tên tính
theo name-from-content ⇒ "Pick date & timeDue at" (placeholder dính liền
nhãn), và tên ĐỔI mỗi lần đổi giá trị: "12/08/2026Due at". Screen reader
đọc giá trị trước nhãn.

Vá bằng aria-labelledby trỏ span nhãn, chỉ phát khi có label — không có
label thì name-from-content (placeholder) vẫn đúng, giữ 21 test cũ xanh.
Sinh id nội bộ bằng useId vì cả 9 site có label đều không truyền id.

Không làm đỏ test nào: cả 5 file test ở call site đều vi.mock component
này, và index.test.tsx không truyền label ở test nào.

Kèm prop hint (đặt NGOÀI trigger — trong trigger thì nó thành phần của
tên, và là nút lồng trong nút).
MSG
```

---

## Task 6: Vá vi phạm D-219 ở `AssignmentConfigPanel` (BUG, đỏ trước)

**Files:**

- Modify: `src/app/teach/components/AssignmentConfigPanel.tsx:31` (import), `:84` (hook)
- Test: `src/app/teach/components/AssignmentConfigPanel.test.tsx` _(sửa/tạo — project `dom`)_

**Bằng chứng:** server `src/app/api/lessons/[id]/assignment/route.ts:62` dùng
`requireFeatureForTier(ctx.ownerTier, FEATURES.GRADING_RUBRIC)`; client `:84` dùng
`useFeature` (tier actor). `useOwnerFeature(key: string): boolean` — **trả boolean trần**, không
`{ allowed }` (`src/contexts/OwnerEntitlementContext.tsx:56`). Provider có ở
`src/app/teach/lessons/[id]/page.tsx:72`.

- [ ] **Step 1: `Read` file test hiện có**

```bash
ls src/app/teach/components/AssignmentConfigPanel*.test.tsx
```

Nếu chưa có file test ⇒ tạo mới. **`Read` file nguồn `:1-120` và `:600-680`** để biết đúng props
và cách mock `EntitlementContext`/`OwnerEntitlementContext`. Bắt chước một file test `/teach` sẵn
có dùng `useOwnerFeature` — `src/app/teach/components/CourseEditor.owner-gate.test.tsx` là mẫu
gần nhất (`CourseEditor.tsx:102` dùng `useOwnerFeature`). **Đừng đoán khuôn mock.**

- [ ] **Step 2: Viết test thất bại — co-teacher tier CAO hơn chủ khoá**

```tsx
it("co-teacher tier ultra trên khoá của chủ tier free vẫn thấy rubric KHOÁ (gate giải trên tier chủ khoá, D-219)", () => {
  // actor = ultra (mở), owner = free (khoá). Server dùng ownerTier ⇒ phải theo owner.
  renderPanel({ actorHas: [FEATURES.GRADING_RUBRIC], ownerHas: [] });
  expect(screen.queryByRole("group", { name: /rubric/i })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /nâng cấp|upgrade/i })).toBeInTheDocument();
});

it("co-teacher tier free trên khoá của chủ tier ultra thấy rubric MỞ", () => {
  renderPanel({ actorHas: [], ownerHas: [FEATURES.GRADING_RUBRIC] });
  expect(screen.getByRole("checkbox", { name: /rubric/i })).toBeEnabled();
});
```

`renderPanel` là helper đặt trong file test, mock hai context. **Tên/vai trò của các selector
trên là dự kiến** — `Read` code `:610-670` để lấy đúng element và đúng khoá i18n rồi chỉnh, đừng
để nguyên nếu không khớp.

- [ ] **Step 3: Chạy để thấy ĐỎ**

```bash
npx vitest run --project dom src/app/teach/components/AssignmentConfigPanel.test.tsx
```

Kỳ vọng: test 1 ĐỎ (client đang đọc tier actor = ultra ⇒ hiện rubric MỞ trong khi phải khoá);
test 2 ĐỎ (actor free ⇒ khoá trong khi phải mở).

- [ ] **Step 4: Sửa import và hook**

`:31`:

```ts
import { useEntitlements } from "@/contexts/EntitlementContext";
import { useOwnerFeature } from "@/contexts/OwnerEntitlementContext";
```

`:84`:

```ts
// D-219: server giải gate này trên tier CHỦ KHOÁ
// (api/lessons/[id]/assignment/route.ts:62 → requireFeatureForTier(ctx.ownerTier, …)),
// nên client phải dùng useOwnerFeature. useFeature (tier actor) làm co-teacher
// lệch tier thấy sai ổ khoá: mở rồi 403 khi lưu, hoặc khoá dù server sẽ nhận.
const canRubric = useOwnerFeature(FEATURES.GRADING_RUBRIC);
```

`useEntitlements` **giữ lại** — `:85` dùng `openUpgrade` từ nó.

- [ ] **Step 5: Kiểm `useFeature` còn được dùng trong file không**

```bash
grep -n "useFeature" src/app/teach/components/AssignmentConfigPanel.tsx
```

Phải ra **0**. Còn sót thì import lẻ sẽ làm `npm run lint` đỏ (`no-unused-vars`).

- [ ] **Step 6: Chạy để thấy XANH**

```bash
npx vitest run --project dom src/app/teach/components/AssignmentConfigPanel.test.tsx
```

- [ ] **Step 7: Commit**

```bash
git branch --show-current
git checkout -- next-env.d.ts 2>/dev/null || true
npx prettier --write src/app/teach/components/AssignmentConfigPanel.tsx src/app/teach/components/AssignmentConfigPanel.test.tsx
git add src/app/teach/components/AssignmentConfigPanel.tsx src/app/teach/components/AssignmentConfigPanel.test.tsx
git commit -F - <<'MSG'
fix(teach): gate rubric giải trên tier CHỦ KHOÁ, không tier actor (D-219)

Đo được: server api/lessons/[id]/assignment/route.ts:62 dùng
requireFeatureForTier(ctx.ownerTier, GRADING_RUBRIC) nhưng client
AssignmentConfigPanel:84 dùng useFeature (tier actor) ⇒ co-teacher lệch
tier với chủ khoá thấy sai ổ khoá.

Vá bằng useOwnerFeature (trả boolean trần, không {allowed}). Provider đã
có ở teach/lessons/[id]/page.tsx:72.

Sửa kèm Đ-7 vì canRubric quyết định nhánh render của 3 ô rubric mà pha 1
phải gắn nhãn — sửa nhãn mà không sửa gate thì test nhánh mở đứng trên
tiền đề sai.
MSG
```

---

## CHECKPOINT 1 — hết Pha 0

- [ ] `npx vitest run 2>&1 | tail -20` — cùng số `passed` như Task 1, 0 fail
- [ ] `npm run lint 2>&1 | grep -E '^D:' | grep -v design-review.local | wc -l` → **0**
- [ ] `npm run build` → exit 0 (xoá `.next` rồi build lại nếu type đỏ ở route cũ)
- [ ] Chụp lại drawer `CourseEditor` và so với ảnh TRƯỚC ở Task 1 — 49 nhãn `/teach` phải
      **không đổi hình**; 6 chỗ `ModernField` và 13 chỗ `subtitle2` **đổi có chủ đích**
- [ ] Báo owner: số đo, ảnh, và mọi rủi ro thấy được (kể cả không sửa)

---

## Task 7: Pha 1 — `MediaManager` (4 `FieldLabel`, 5 ô)

Bắt đầu Pha 1 bằng file **nhỏ nhất** để chốt công thức trước khi áp lên file lớn.

**Files:**

- Modify: `src/app/teach/multimedia/MediaManager.tsx` — `FieldLabel` ở `:957/:974/:989/:1010`;
  ô thiếu tên ở `:787` (search, **không** có `FieldLabel`), `:958/:975/:990/:1011`
- Test: `src/app/teach/multimedia/MediaManager.test.tsx` _(sửa/tạo — project `dom`)_

**Công thức (dùng cho mọi task Pha 1 — đây là đặc tả đầy đủ, không phải gợi ý):**

**Shape A — `FieldLabel` + `ModernTextField` (không `hint`):**

```tsx
// TRƯỚC
<FieldLabel label={t("teach.media.fieldName")} />
<ModernTextField fullWidth value={…} onChange={…} />

// SAU
<ModernTextField
  id="media-field-name"
  label={t("teach.media.fieldName")}
  labelPlacement="above"
  fullWidth
  value={…}
  onChange={…}
/>
```

**Shape B — `FieldLabel` + `ModernTextField` **có** `hint`:**

```tsx
// TRƯỚC
<FieldLabel label={t("teach.fields.title")} required hint={t("teach.fields.tips.title")} />
<ModernTextField required fullWidth value={…} onChange={…} />

// SAU
<ModernTextField
  id="course-title"
  label={t("teach.fields.title")}
  labelPlacement="above"
  hint={t("teach.fields.tips.title")}
  required
  fullWidth
  value={…}
  onChange={…}
/>
```

**Shape C — `FieldLabel` + nhóm phi-input:**

```tsx
// TRƯỚC
<FieldLabel label={t("teach.assignment.submissionTypes")} required />
<ToggleButtonGroup value={…} onChange={…}>…</ToggleButtonGroup>

// SAU
<ModernField id="submission-types" label={t("teach.assignment.submissionTypes")} required>
  <ToggleButtonGroup value={…} onChange={…}>…</ToggleButtonGroup>
</ModernField>
```

**Shape D — hàng lặp trong nhóm (spec §2.5):** nhóm bọc `ModernField`, **từng hàng** nhận
`aria-label` có chỉ số:

```tsx
<ModernField id="course-outcomes" label={t("teach.fields.outcomes")} hint={t("teach.fields.tips.outcomes")}>
  <Stack spacing={1}>
    {meta.outcomes.map((outcome, i) => (
      <Stack key={i} direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <ModernTextField
          id={`course-outcome-${i}`}
          aria-label={t("teach.fields.outcomeItem", { n: i + 1 })}
          fullWidth
          value={outcome}
          …
        />
```

**Shape E — ô không cần nhãn nhìn thấy (search / hàng lặp không có `FieldLabel`):**

```tsx
<ModernTextField
  id="media-search"
  kind="search"
  aria-label={t("teach.media.search")}
  placeholder={t("teach.media.search")}
  …
/>
```

**Quy tắc `id`:** kebab-case, ổn định, có tiền tố theo bề mặt (`media-`, `course-`, `lesson-`,
`assignment-`, `bank-`, `submission-`). Hàng lặp thêm hậu tố chỉ số. **`id` phải là duy nhất
trong một trang** — nếu drawer có thể mở nhiều instance thì dùng `useId()` làm tiền tố thay vì
chuỗi cứng. **`Read` component để xác định** trước khi chọn.

**Quy tắc `hint`:** `hint` của `FieldLabel` chuyển **nguyên xi** sang prop `hint`. Không đổi
chuỗi, không đổi khoá i18n.

**Quy tắc `required`:** `FieldLabel required` ⇒ `required` trên input (nó tự vẽ dấu `*`). Không
để **cả hai** chỗ vẽ `*`.

- [ ] **Step 1: `Read` cả 5 vùng**

```bash
sed -n '780,800p;950,1020p' src/app/teach/multimedia/MediaManager.tsx
```

Xác nhận `file:line` khớp plan. Lệch ⇒ tin code, ghi lại chỗ lệch.

- [ ] **Step 2: Viết test thất bại**

```tsx
it("mọi ô trong drawer media tìm được bằng nhãn", async () => {
  await openMediaDrawer(); // helper trong file test
  expect(screen.getByLabelText("Name")).toBeInstanceOf(HTMLInputElement);
  expect(screen.getByLabelText("Description")).toBeInTheDocument();
  expect(screen.getByLabelText("URL")).toBeInTheDocument();
});

it("hộp tìm kiếm có tên khả truy cập dù không có nhãn nhìn thấy", () => {
  renderManager();
  expect(screen.getByRole("searchbox", { name: /search/i })).toBeInTheDocument();
});
```

**Trước khi viết:** `Read` file test hiện có (nếu có) để dùng đúng helper render và đúng chuỗi
i18n **en** (mặc định của `renderWithProviders` là `locale: "en"`). Nếu `role="searchbox"` không
đúng (MUI render `<input type="text">` ⇒ role `textbox`), **chạy probe rồi mới chốt** — đừng đoán.

- [ ] **Step 3: Chạy để thấy ĐỎ**

```bash
npx vitest run --project dom src/app/teach/multimedia/MediaManager.test.tsx
```

- [ ] **Step 4: Áp công thức cho 5 site**

`:957/:958` → Shape A · `:974/:975` → Shape A · `:989/:990` → Shape A ·
`:1010/:1011` → Shape A · `:787` → Shape E.

Sau khi sửa, **xoá import `FieldLabel`** khỏi `:27` nếu không còn dùng:

```bash
grep -c "<FieldLabel" src/app/teach/multimedia/MediaManager.tsx   # phải là 0
```

- [ ] **Step 5: Chạy để thấy XANH + full suite của file**

```bash
npx vitest run --project dom src/app/teach/multimedia/MediaManager.test.tsx
```

- [ ] **Step 6: Tự phản biện trước khi commit (bắt buộc, `CLAUDE.md`)**

- Hành vi **ẩn**: `ModernTextField` có bị component cha `cloneElement` bơm prop? `Read` cha.
- Edge case: `label` rỗng ⇒ `above` là `false` (`ModernTextField:66`) ⇒ **không** có nhãn. Có site
  nào truyền chuỗi i18n có thể rỗng?
- `id` trùng: drawer media có mở được nhiều lần cùng lúc?
- Vai: file này rẽ theo vai nào? Nếu không rẽ ⇒ **nói rõ là không rẽ**, đừng nhận vơ phủ 4 vai.

- [ ] **Step 7: Commit**

```bash
git branch --show-current
git checkout -- next-env.d.ts 2>/dev/null || true
npx prettier --write src/app/teach/multimedia/MediaManager.tsx src/app/teach/multimedia/MediaManager.test.tsx
git add src/app/teach/multimedia/MediaManager.tsx src/app/teach/multimedia/MediaManager.test.tsx
git commit -F - <<'MSG'
feat(teach): nhãn thật cho 5 ô trong MediaManager — Đ-7 pha 1

4 FieldLabel → label + labelPlacement="above" (nhãn nối bằng htmlFor),
1 hộp tìm kiếm → aria-label. Mọi ô có id để tầng 1 báo lỗi form
(D-317/318) focus được đúng ô.
MSG
```

---

## Task 8: Pha 1 — `SubmissionsManager` (4 `FieldLabel`, 4 ô)

**Files:**

- Modify: `src/app/teach/components/SubmissionsManager.tsx` — `FieldLabel` `:526/:575/:603/:624`;
  ô `:576/:604/:625/:638`
- Test: `src/app/teach/components/SubmissionsManager.test.tsx` _(sửa/tạo)_

**Đặc thù file này — ĐỌC KỸ:**

1. **`:526` KHÔNG phải nhãn trường.** `FieldLabel label={t("teach.submissions.attachments")}` đứng
   trên một `<Stack>` **danh sách tệp chỉ-đọc**. Bọc nó trong `ModernField` là sai (group không có
   control nào). Thay bằng:

   ```tsx
   <Typography variant="subtitle2" sx={{ mb: 0.75 }}>
     {t("teach.submissions.attachments")}
   </Typography>
   ```

2. **`:575` và `:603` là nhãn ĐỘNG**, dựng từ dữ liệu, không phải khoá i18n:
   ``label={`${i + 1}. ${q.prompt.slice(0, 80)} (${q.maxPoints})`}`` và
   ``label={`${c.title} (${c.maxPoints})`}``. Chuyển nguyên xi sang prop `label` — **không** i18n
   hoá, **không** đổi cách dựng chuỗi. `id` phải có chỉ số: ``id={`submission-q-${i}`}``.

3. **`:638` không có `FieldLabel`** — nó là ô feedback với `placeholder={t("teach.submissions.feedbackPlaceholder")}`.
   Chuỗi đó là _gợi ý_, không phải tên. **Cần khoá i18n mới**
   `teach.submissions.feedbackLabel` ở **cả** `vi.ts` và `en.ts`. `Read` quanh khoá
   `feedbackPlaceholder` trong cả hai file để đặt khoá mới cạnh nó, đúng thứ tự.

- [ ] **Step 1: `Read` 4 vùng + tra khoá i18n**

```bash
sed -n '520,535p;570,585p;598,650p' src/app/teach/components/SubmissionsManager.tsx
grep -n "feedbackPlaceholder" src/i18n/messages/vi.ts src/i18n/messages/en.ts
```

- [ ] **Step 2: Viết test thất bại**

```tsx
it("ô điểm từng câu có nhãn động kèm số thứ tự", async () => {
  await openGradingDrawer();
  expect(screen.getByLabelText(/^1\. /)).toBeInstanceOf(HTMLInputElement);
});

it("ô nhận xét có nhãn, không chỉ có placeholder", async () => {
  await openGradingDrawer();
  expect(screen.getByLabelText("Feedback")).toBeInTheDocument();
});

it("nhãn danh sách tệp KHÔNG dựng ra group rỗng", async () => {
  await openGradingDrawer();
  expect(screen.queryByRole("group", { name: /attachment/i })).not.toBeInTheDocument();
});
```

- [ ] **Step 3: Chạy để thấy ĐỎ**

```bash
npx vitest run --project dom src/app/teach/components/SubmissionsManager.test.tsx
```

- [ ] **Step 4: Thêm khoá i18n**

`src/i18n/messages/vi.ts` — cạnh `feedbackPlaceholder`:

```ts
      feedbackLabel: "Nhận xét",
```

`src/i18n/messages/en.ts`:

```ts
      feedbackLabel: "Feedback",
```

**Chỉ dùng đúng cấu trúc lồng mà file đang dùng** — `Read` trước, đừng đoán độ sâu.

- [ ] **Step 5: Áp công thức**

`:526` → `Typography` (mục 1 ở trên) · `:575/:576` → Shape A + nhãn động ·
`:603/:604` → Shape A + nhãn động · `:624/:625` → Shape A · `:638` → Shape A với khoá mới.

- [ ] **Step 6: Xanh + full suite**

```bash
npx vitest run --project dom src/app/teach/components/SubmissionsManager.test.tsx
grep -c "<FieldLabel" src/app/teach/components/SubmissionsManager.tsx   # phải là 0
```

- [ ] **Step 7: Tự phản biện** — như Task 7 Step 6. Riêng file này: nhãn động có thể **rỗng**
      (`q.prompt` rỗng ⇒ label `"1.  (5)"`); `slice(0, 80)` có thể cắt giữa ký tự tổ hợp tiếng
      Việt. Nêu ra kể cả không sửa.

- [ ] **Step 8: Commit**

```bash
git branch --show-current
git checkout -- next-env.d.ts 2>/dev/null || true
npx prettier --write src/app/teach/components/SubmissionsManager.tsx src/app/teach/components/SubmissionsManager.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/teach/components/SubmissionsManager.tsx src/app/teach/components/SubmissionsManager.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -F - <<'MSG'
feat(teach): nhãn thật cho 4 ô trong SubmissionsManager — Đ-7 pha 1

3 FieldLabel → label + labelPlacement="above" (2 trong đó là nhãn ĐỘNG
dựng từ dữ liệu, chuyển nguyên xi). Ô nhận xét :638 chỉ có placeholder
nên thêm khoá teach.submissions.feedbackLabel ở cả vi và en.

FieldLabel :526 KHÔNG phải nhãn trường — nó gắn cho danh sách tệp
chỉ-đọc, nên thành Typography thường chứ không bọc ModernField (group
không có control nào là sai).
MSG
```

---

## Task 9: Pha 1 — `BankManager` (5 `FieldLabel`, 7 ô)

**Files:**

- Modify: `src/app/teach/components/BankManager.tsx` — `FieldLabel` `:703/:714/:744/:756/:814`;
  ô `:478` (search) `:704 :715 :745 :776` (hàng option) `:815 :835` (tags)
- Test: `src/app/teach/components/BankManager.test.tsx` _(sửa/tạo)_

**Đặc thù:**

1. `:756` `FieldLabel label={t("teach.bank.options")}` đứng trên `<Stack>` các hàng
   `FormControlLabel` + `ModernTextField` ⇒ **Shape C + Shape D**: bọc `ModernField`, mỗi hàng ô
   `:776` nhận `aria-label` có chỉ số ⇒ **khoá i18n mới** `teach.bank.optionItem` với tham số `n`.
2. `:478` là hộp tìm kiếm ⇒ Shape E, tái dùng `teach.bank.search`.
3. `:835` là ô tags, `placeholder={t("teach.bank.tagsPlaceholder")}`, không có `FieldLabel` ⇒
   **khoá i18n mới** `teach.bank.tagsLabel`.
4. `:715` là `ModernTextField select` (dropdown loại câu hỏi) — `Read` xác nhận. Với `select`,
   `labelPlacement="above"` **có thể** hoạt động khác; **chạy probe test trước** rồi mới chốt.

- [ ] **Step 1: `Read` 7 vùng + tra khoá i18n**

```bash
sed -n '470,485p;700,790p;810,845p' src/app/teach/components/BankManager.tsx
grep -n "bank:" -A 3 src/i18n/messages/vi.ts | head -20
```

- [ ] **Step 2: Probe cho `ModernTextField select` + `labelPlacement="above"`**

Tạo tạm `src/components/ModernTextField/probe-select.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernTextField from "./index";

describe("PROBE select + labelPlacement=above", () => {
  it("reports how the select is named", () => {
    renderWithProviders(
      <ModernTextField
        select
        label="Loại"
        labelPlacement="above"
        id="k"
        value="a"
        onChange={() => {}}
      >
        <option value="a">A</option>
      </ModernTextField>,
    );
    // eslint-disable-next-line no-console
    console.log("[PROBE:select]", document.body.innerHTML.slice(0, 1200));
  });
});
```

```bash
npx vitest run --project dom --silent=false --reporter=verbose src/components/ModernTextField/probe-select.test.tsx 2>&1 | grep PROBE
rm src/components/ModernTextField/probe-select.test.tsx
```

Đọc output, chốt selector, **rồi mới** viết test thật. Nếu `select` không nối được bằng
`htmlFor` ⇒ dùng `aria-labelledby` cho site đó và **ghi rõ lý do trong comment**.

- [ ] **Step 3: Viết test thất bại**

```tsx
it("ô đề bài và điểm trong drawer câu hỏi tìm được bằng nhãn", async () => {
  await openQuestionDrawer();
  expect(screen.getByLabelText("Prompt")).toBeInTheDocument();
  expect(screen.getByLabelText("Points")).toBeInTheDocument();
});

it("nhóm phương án là một group có tên, mỗi hàng có tên riêng theo chỉ số", async () => {
  await openQuestionDrawer();
  expect(screen.getByRole("group", { name: "Options" })).toBeInTheDocument();
  expect(screen.getByLabelText("Option 1")).toBeInTheDocument();
  expect(screen.getByLabelText("Option 2")).toBeInTheDocument();
});

it("hộp tìm kiếm bank có tên khả truy cập", () => {
  renderManager();
  expect(screen.getByLabelText(/search/i)).toBeInTheDocument();
});
```

- [ ] **Step 4: Chạy để thấy ĐỎ**

```bash
npx vitest run --project dom src/app/teach/components/BankManager.test.tsx
```

- [ ] **Step 5: Thêm 2 khoá i18n (cả vi + en)**

`vi.ts`: `optionItem: "Phương án {n}"`, `tagsLabel: "Thẻ"`
`en.ts`: `optionItem: "Option {n}"`, `tagsLabel: "Tags"`

**Xác nhận cú pháp nội suy** mà `translate()` dùng — `Read` `src/i18n/index.ts` và một khoá sẵn
có dùng tham số (ví dụ `teach.submissions.gradeField` dùng `{ max }`). **Đừng đoán `{n}` vs `%s`.**

- [ ] **Step 6: Áp công thức**

`:703/:704` → B (có `required`) · `:714/:715` → A/select theo probe · `:744/:745` → A ·
`:756` + `:776` → C + D · `:814/:815` → A · `:478` → E · `:835` → A với `tagsLabel`.

- [ ] **Step 7: Xanh + kiểm sạch**

```bash
npx vitest run --project dom src/app/teach/components/BankManager.test.tsx
grep -c "<FieldLabel" src/app/teach/components/BankManager.tsx   # phải là 0
```

- [ ] **Step 8: Tự phản biện** — như Task 7 Step 6. Riêng file này: `FormControlLabel` bọc
      `Checkbox` ở `:760-763` đã có nhãn (đo được), **đừng** thêm `aria-label` cho nó nữa (nhãn
      đôi). Nhóm option rỗng ⇒ `ModernField` dựng group không có control — nêu ra.

- [ ] **Step 9: Commit** (khuôn như Task 8, đổi tên file và nội dung message cho khớp)

---

## Task 10: Pha 1 — `CourseEditor` (12 `FieldLabel`, 9 ô)

**Files:**

- Modify: `src/app/teach/components/CourseEditor.tsx` — `FieldLabel`
  `:948 :962 :991 :1011 :1028 :1096 :1117 :1133 :1147 :1196 :1208 :1232`; ô
  `:953 :967 :996 :1015 :1039 :1097 :1118 :1134 :1148`
- Test: `src/app/teach/components/CourseEditor*.test.tsx` _(sửa — đã có nhiều file)_

**Đặc thù — 12 `FieldLabel` nhưng chỉ 9 ô ⇒ 3 cái đứng trên NHÓM:**

| `FieldLabel`              | Đứng trên                                       | Shape                      |
| ------------------------- | ----------------------------------------------- | -------------------------- |
| `:948` title (hint)       | `ModernTextField:953`                           | B                          |
| `:962` slug (hint)        | `ModernTextField:967`                           | B                          |
| `:991` excerpt (hint)     | `ModernTextField:996` textarea                  | B                          |
| `:1011`                   | `ModernTextField:1015` textarea                 | A/B — `Read` xem có `hint` |
| `:1028` outcomes (hint)   | `Box > Stack >` hàng lặp `ModernTextField:1039` | **D**                      |
| `:1096` category (hint)   | `ModernTextField:1097` select                   | A/B                        |
| `:1117` level (hint)      | `ModernTextField:1118` select                   | A/B                        |
| `:1133` tags (hint)       | `ModernTextField:1134`                          | A/B                        |
| `:1147` series (hint)     | `ModernTextField:1148`                          | A/B                        |
| `:1196` accent (hint)     | `Box > CourseAccentPicker:1198`                 | **C**                      |
| `:1208` background (hint) | `Box > CourseBackgroundPicker`                  | **C**                      |
| `:1232` visibility (hint) | `Box > VisibilitySelector`                      | **C**                      |

**Cạm bẫy `dirtyContainerSx`:** ba site C có `<Box sx={… ? dirtyContainerSx : undefined}>` bọc
control để đánh dấu "đã đổi". Bọc thêm `ModernField` **ngoài** `Box` đó, **giữ nguyên** `Box` và
`dirtyContainerSx` — đừng gộp hai lớp, vì `ModernField` có `sx` riêng và gộp vào sẽ mất chỉ báo
dirty.

**Cạm bẫy `useId`:** `CourseEditor` là file 3000+ dòng, có nhiều drawer. `id` cứng như
`"course-title"` **có thể trùng** nếu hai drawer render cùng lúc. `Read` cấu trúc render (drawer
mở theo state, hay render sẵn rồi ẩn?) rồi quyết định: chuỗi cứng nếu chỉ một instance, `useId()`
làm tiền tố nếu không chắc.

**Khoá i18n mới:** `teach.fields.outcomeItem` (tham số `n`) cho Shape D.

- [ ] **Step 1: `Read` cả 12 vùng** (chia 3 lần đọc để không tràn context)

```bash
sed -n '944,1050p' src/app/teach/components/CourseEditor.tsx
```

```bash
sed -n '1090,1160p' src/app/teach/components/CourseEditor.tsx
```

```bash
sed -n '1190,1250p' src/app/teach/components/CourseEditor.tsx
```

- [ ] **Step 2: Xác định cấu trúc drawer (quyết định `id` cứng vs `useId`)**

```bash
grep -n "ModernFormDrawer\|open=\|useState" src/app/teach/components/CourseEditor.tsx | head -30
```

- [ ] **Step 3: Viết test thất bại**

```tsx
it("mọi ô văn bản trong drawer chi tiết khoá học tìm được bằng nhãn", async () => {
  await openDetailsDrawer();
  for (const name of ["Title", "Slug", "Excerpt"]) {
    expect(screen.getByLabelText(name)).toBeInTheDocument();
  }
});

it("ba nhóm chọn (accent / background / visibility) là group có tên", async () => {
  await openDetailsDrawer();
  expect(screen.getByRole("group", { name: /accent/i })).toBeInTheDocument();
  expect(screen.getByRole("group", { name: /background/i })).toBeInTheDocument();
  expect(screen.getByRole("group", { name: /visibility/i })).toBeInTheDocument();
});

it("mỗi hàng kết quả học tập có tên riêng theo chỉ số", async () => {
  await openDetailsDrawer();
  expect(screen.getByLabelText("Outcome 1")).toBeInTheDocument();
});

it("tooltip của nhãn không chiếm tên của ô", async () => {
  await openDetailsDrawer();
  // hint tồn tại như một nút riêng, ô vẫn tìm được bằng nhãn
  expect(screen.getByRole("button", { name: "Title" })).toBeInTheDocument();
  expect(screen.getByLabelText("Title")).toBeInstanceOf(HTMLInputElement);
});
```

**`Read` một file test `CourseEditor*.test.tsx` sẵn có để dùng đúng helper mở drawer** — có ít
nhất 6 file, đừng viết helper mới nếu đã có.

- [ ] **Step 4: Chạy để thấy ĐỎ**

```bash
npx vitest run --project dom src/app/teach/components/CourseEditor
```

**Ghi nhớ:** file này có **save-flow flaky sẵn** (`CLAUDE.md`). Đỏ ở test save-flow ⇒ chạy lại
riêng để xác nhận flaky, **đừng** đổ cho task này.

- [ ] **Step 5: Thêm khoá i18n `teach.fields.outcomeItem`** (vi + en)

- [ ] **Step 6: Áp công thức cho 12 site** theo bảng trên

- [ ] **Step 7: Xanh + kiểm sạch**

```bash
npx vitest run --project dom src/app/teach/components/CourseEditor
grep -c "<FieldLabel" src/app/teach/components/CourseEditor.tsx   # phải là 0
```

- [ ] **Step 8: Tự phản biện** — như Task 7 Step 6, cộng: **vai** — file này có `isOwner` điều
      khiển `disabled` (đã đo `disabled={!isOwner}` ở `VisibilitySelector:1240`). Test phải phủ
      **cả hai** nhánh `isOwner` — nhãn phải tồn tại ở cả hai, `disabled` chỉ đổi trạng thái.
      Cộng: `useOwnerFeature` ở `:102` — nhánh gate mở/khoá cũng phải có nhãn.

- [ ] **Step 9: Commit**

---

## Task 11: Pha 1 — `LessonEditor` (12 `FieldLabel`, 12 ô)

**Files:**

- Modify: `src/app/teach/components/LessonEditor.tsx` — `FieldLabel`
  `:1048 :1061 :1082 :1136 :1182 :1213 :1272 :1296 :1327 :1347 :1371 :1462`; ô
  `:1049 :1062 :1086 :1137 :1186 :1217 :1276 :1300 :1328 :1351 :1378 :1464`
- Test: `src/app/teach/components/LessonEditor*.test.tsx` _(sửa)_

**Đặc thù:**

1. `:1371` — `Read` xem nó đứng trên gì; 11 site kia là `ModernTextField`, site này chưa xác định.
   Nếu là nhóm ⇒ Shape C.
2. `:1378` có `placeholder={String(effectiveThreshold(rule, null))}` — placeholder là **số động**,
   không phải chuỗi i18n. Nhãn lấy từ `FieldLabel:1371`.
3. `:1462/:1464` — `FieldLabel` đứng trên `<Stack direction="row">` chứa `ModernTextField` **cộng
   một sibling** (đơn vị "giây"?). `Read` để quyết: nếu chỉ một control ⇒ Shape A trên
   `ModernTextField` và giữ `Stack`; nếu nhiều control ⇒ Shape C.
4. `useOwnerFeature` ở `:66` (`AUTOSAVE`) ⇒ có nhánh gate. Nhãn phải tồn tại ở nhánh mở.

- [ ] **Step 1: `Read` 12 vùng** (chia 3 lần đọc)

```bash
sed -n '1044,1145p' src/app/teach/components/LessonEditor.tsx
```

```bash
sed -n '1178,1310p' src/app/teach/components/LessonEditor.tsx
```

```bash
sed -n '1320,1390p;1455,1475p' src/app/teach/components/LessonEditor.tsx
```

- [ ] **Step 2: Viết test thất bại**

```tsx
it("ô tiêu đề và loại bài trong drawer bài học tìm được bằng nhãn", async () => {
  await openLessonDrawer();
  expect(screen.getByLabelText("Title")).toBeInstanceOf(HTMLInputElement);
  expect(screen.getByLabelText(/lesson type/i)).toBeInTheDocument();
});

it("ô ngưỡng hoàn thành có nhãn, không chỉ có placeholder là con số", async () => {
  await openLessonDrawer();
  await openCompletionSection();
  expect(screen.getByLabelText(/threshold|ngưỡng/i)).toBeInTheDocument();
});

it("nhãn vẫn có ở nhánh AUTOSAVE mở (gate tier CHỦ KHOÁ)", async () => {
  await openLessonDrawer({ ownerHas: [FEATURES.AUTOSAVE] });
  expect(screen.getByLabelText(/interval/i)).toBeInTheDocument();
});
```

- [ ] **Step 3: Chạy để thấy ĐỎ**

```bash
npx vitest run --project dom src/app/teach/components/LessonEditor
```

- [ ] **Step 4: Áp công thức cho 12 site**

- [ ] **Step 5: Xanh + kiểm sạch**

```bash
npx vitest run --project dom src/app/teach/components/LessonEditor
grep -c "<FieldLabel" src/app/teach/components/LessonEditor.tsx   # phải là 0
```

- [ ] **Step 6: Tự phản biện** — như Task 7 Step 6, cộng nhánh `AUTOSAVE` mở/khoá.

- [ ] **Step 7: Commit**

---

## Task 12: Pha 1 — `AssignmentConfigPanel` (12 `FieldLabel`, 12 ô + 1 DTP) và XOÁ `FieldLabel`

**Files:**

- Modify: `src/app/teach/components/AssignmentConfigPanel.tsx` — `FieldLabel`
  `:293 :302 :319 :334 :343 :476 :487 :506 :517 :528 :543 :554`; ô
  `:294 :335 :344 :477 :507 :518 :529 :544 :555 :646 :652 :658`; DTP `:303`
- Modify: `src/components/ModernFormDrawer/index.tsx` — **XOÁ** `FieldLabel` (`:115-138`)
- Test: `src/app/teach/components/AssignmentConfigPanel.test.tsx`,
  `src/components/ModernFormDrawer/index.test.tsx` _(xoá 3 test của `FieldLabel`)_

**Đặc thù:**

| Site                                    | Đứng trên                              | Shape                                    |
| --------------------------------------- | -------------------------------------- | ---------------------------------------- |
| `:293/:294` maxPoints, `required`       | `ModernTextField`                      | A                                        |
| `:302/:303` dueAt                       | **`ModernDateTimePicker`**             | A qua prop `label` + `id` (Task 5 đã vá) |
| `:319/:320` submissionTypes, `required` | `ToggleButtonGroup`                    | **C**                                    |
| `:334/:335`, `:343/:344`                | `ModernTextField`                      | A                                        |
| `:476/:477` questionPrompt, `required`  | `ModernTextField`                      | A                                        |
| `:487/:488` questionInputKind           | `ToggleButtonGroup`                    | **C**                                    |
| `:506 :517 :528`                        | `ModernTextField`                      | A                                        |
| `:543 :554`                             | `ModernTextField`                      | A                                        |
| `:646 :652 :658` rubric                 | không có `FieldLabel`, chỉ placeholder | **D** — hàng lặp                         |

**Rubric (`:642-665`) là hàng lặp** — bọc `ModernField` cho nhóm và cho mỗi ô một `aria-label` có
chỉ số. Placeholder đã có khoá i18n (`criterionTitle`/`criterionDesc`/`criterionPoints`) và chúng
**đọc được như nhãn** ⇒ **tái dùng**, chỉ cần khoá mới cho _nhóm_ (`teach.assignment.rubricGroup`)
và cho _chỉ số_ (`teach.assignment.criterionRow` với `{n}`).

**Nhánh tier:** rubric chỉ render khi `canRubric` — Task 6 đã đổi nó sang `useOwnerFeature`. Test
phải render với `ownerHas: [GRADING_RUBRIC]`.

**Sửa kèm i18n:** `:666` `aria-label="remove"` là **tiếng Anh cứng**, vi phạm luật i18n. Đổi sang
`t("teach.assignment.removeCriterion")` + 2 khoá mới. (Nợ có sẵn, cùng file cùng loại việc.)

- [ ] **Step 1: `Read` cả 5 vùng**

```bash
sed -n '288,350p' src/app/teach/components/AssignmentConfigPanel.tsx
```

```bash
sed -n '470,560p' src/app/teach/components/AssignmentConfigPanel.tsx
```

```bash
sed -n '605,680p' src/app/teach/components/AssignmentConfigPanel.tsx
```

- [ ] **Step 2: Viết test thất bại**

```tsx
it("ô điểm và hạn nộp tìm được bằng nhãn", async () => {
  renderPanel({ ownerHas: [] });
  expect(screen.getByLabelText(/max points/i)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /due/i })).toBeInTheDocument();
});

it("hai nhóm toggle là group có tên", async () => {
  renderPanel({ ownerHas: [] });
  expect(screen.getByRole("group", { name: /submission types/i })).toBeInTheDocument();
});

it("ba ô rubric có nhãn kèm chỉ số hàng (nhánh tier CHỦ KHOÁ mở)", async () => {
  renderPanel({ ownerHas: [FEATURES.GRADING_RUBRIC] });
  await addCriterion();
  expect(screen.getByLabelText(/criterion 1.*title/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/criterion 1.*points/i)).toBeInTheDocument();
});

it('nút xoá tiêu chí có nhãn đã i18n, không phải chuỗi "remove" cứng', async () => {
  renderPanel({ ownerHas: [FEATURES.GRADING_RUBRIC] });
  await addCriterion();
  expect(screen.queryByRole("button", { name: "remove" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /remove criterion/i })).toBeInTheDocument();
});
```

- [ ] **Step 3: Chạy để thấy ĐỎ**

```bash
npx vitest run --project dom src/app/teach/components/AssignmentConfigPanel.test.tsx
```

- [ ] **Step 4: Thêm khoá i18n** (vi + en): `rubricGroup`, `criterionRow` (`{n}`),
      `removeCriterion`

- [ ] **Step 5: Áp công thức cho 12 site + 1 DTP + `aria-label` i18n**

- [ ] **Step 6: XOÁ `FieldLabel`**

```bash
grep -rn "<FieldLabel\|FieldLabel" src --include=*.tsx | grep -v "\.test\."
```

Phải ra **0**. Rồi:

- Xoá `export function FieldLabel` (`src/components/ModernFormDrawer/index.tsx:115-138`).
- Xoá `ModernHelpTooltip` khỏi import của file đó **nếu** không còn dùng.
- Sửa JSDoc `:14-15` (đang nói "Compose the body from `DrawerSection` and `FieldLabel`").
- Xoá 3 test `FieldLabel` trong `src/components/ModernFormDrawer/index.test.tsx` và import của nó.

```bash
grep -rn "FieldLabel" src | grep -v "ModernTextFieldLabel"   # phải ra 0
```

**Cẩn thận:** `ModernTextField/index.tsx:18` có type tên `ModernTextFieldLabelPlacement` — chuỗi
`FieldLabel` **nằm trong** tên đó. Đừng xoá lẫn.

- [ ] **Step 7: Xanh + full suite**

```bash
npx vitest run 2>&1 | tail -20
```

- [ ] **Step 8: Tự phản biện** — như Task 7 Step 6, cộng nhánh `canRubric` mở/khoá và nhánh
      `preview`.

- [ ] **Step 9: Commit**

```bash
git branch --show-current
git checkout -- next-env.d.ts 2>/dev/null || true
npx prettier --write src/app/teach/components/AssignmentConfigPanel.tsx src/app/teach/components/AssignmentConfigPanel.test.tsx src/components/ModernFormDrawer/index.tsx src/components/ModernFormDrawer/index.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add -A src/app/teach/components/AssignmentConfigPanel.tsx src/app/teach/components/AssignmentConfigPanel.test.tsx src/components/ModernFormDrawer src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -F - <<'MSG'
feat(teach): nhãn thật cho 13 ô AssignmentConfigPanel, XOÁ FieldLabel — Đ-7 pha 1

10 ô văn bản + 1 ModernDateTimePicker → label + labelPlacement="above";
2 ToggleButtonGroup → ModernField (aria-labelledby); 3 ô rubric là hàng
lặp nên nhóm bọc ModernField và mỗi ô có aria-label kèm chỉ số hàng —
nếu mọi hàng cùng một tên thì screen reader không phân biệt được hàng 2
với hàng 5.

Sửa kèm :666 aria-label="remove" (tiếng Anh cứng, vi phạm luật i18n).

FieldLabel bị xoá khỏi ModernFormDrawer: 0 call site còn lại. Nó dựng
Typography trần nên nhìn như nhãn mà không nối với ô nào — đó là toàn bộ
lý do của Đ-7.
MSG
```

---

## CHECKPOINT 2 — hết Pha 1

- [ ] `grep -rn "FieldLabel" src | grep -v ModernTextFieldLabel` → **0**
- [ ] `npx vitest run` → 0 fail (trừ save-flow flaky đã biết, phải xác nhận riêng)
- [ ] `npm run lint 2>&1 | grep -E '^D:' | grep -v design-review.local | wc -l` → **0**
- [ ] `npm run build` → exit 0
- [ ] `node design-review.local/scan-phase.mjs` → **Pha 1 phải về 0 ô thiếu tên**
- [ ] **Chụp màn hình** drawer `CourseEditor` + `LessonEditor` + `AssignmentConfigPanel`, so với
      ảnh TRƯỚC ở Task 1 — 49 nhãn phải **không đổi hình**
- [ ] Báo owner: số đo, ảnh trước/sau, rủi ro thấy được

---

## Task 13: Pha 2 — `ChartQuestionFields` (3 ô)

**Files:**

- Modify: `src/app/teach/components/ChartQuestionFields.tsx` — ô `:318 :362 :418`
- Test: `src/app/teach/components/ChartQuestionFields.test.tsx` _(sửa — đã có)_

Ba ô đều là **hàng lặp** với placeholder `xLabelPlaceholder` / `partLabelPlaceholder` /
`distractorPlaceholder`. Nhãn nhìn thấy hiện là `Typography variant="caption"` trần (idiom thứ 4).

**Quyết định cho từng ô — `Read` rồi chọn:** nếu `Typography caption` đứng trên **nhóm** ⇒ Shape C

- D. Nếu đứng trên **một ô** ⇒ Shape A và xoá `Typography` (nhãn chuyển vào prop).

**Ràng buộc D-142:** khối CHART là tính năng gated `INTERACTIVE_CHART` (ultra). Test phải render
nhánh mở. **CHART label không mang được math** (`CLAUDE.md`) — không đụng tới việc đó.

- [ ] **Step 1: `Read` 3 vùng + tìm nhãn `caption` tương ứng**

```bash
sed -n '305,330p;350,375p;405,430p' src/app/teach/components/ChartQuestionFields.tsx
grep -n 'variant="caption"' src/app/teach/components/ChartQuestionFields.tsx
```

- [ ] **Step 2: Viết test thất bại**

```tsx
it("mỗi ô nhãn trục / phần / gây nhiễu có tên riêng theo chỉ số", async () => {
  renderChartFields({ ownerHas: [FEATURES.INTERACTIVE_CHART] });
  expect(screen.getByLabelText(/x label 1/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/part 1/i)).toBeInTheDocument();
});
```

- [ ] **Step 3: Chạy để thấy ĐỎ**

```bash
npx vitest run --project dom src/app/teach/components/ChartQuestionFields.test.tsx
```

- [ ] **Step 4: Thêm khoá i18n cần thiết** (vi + en) — số khoá **chốt sau khi đọc code**, không
      ước ở đây

- [ ] **Step 5: Áp công thức**

- [ ] **Step 6: Xanh**

```bash
npx vitest run --project dom src/app/teach/components/ChartQuestionFields.test.tsx
```

- [ ] **Step 7: Tự phản biện + Step 8: Commit**

---

## Task 14: Pha 2 — `QuizEditor` (11 ô)

**Files:**

- Modify: `src/app/teach/components/QuizEditor.tsx` — ô
  `:622 :633 :1182 :1241 :1413 :1455 :1519 :1686 :1735 :1878 :2025`
- Test: `src/app/teach/components/QuizEditor*.test.tsx` _(sửa)_

**11 ô, tất cả là hàng lặp trong các khối theo loại câu hỏi:**

| Ô       | Placeholder hiện có                  | Khối                    |
| ------- | ------------------------------------ | ----------------------- |
| `:622`  | (không)                              | choice option           |
| `:633`  | `teach.quiz.optionPlaceholder`       | choice option textarea  |
| `:1182` | `blankVariantPlaceholder`            | FILL_BLANK biến thể     |
| `:1241` | `blankDistractorPlaceholder`         | FILL_BLANK gây nhiễu    |
| `:1413` | `pairLeft`                           | MATCHING                |
| `:1455` | `pairRight`                          | MATCHING                |
| `:1519` | `extraRightPlaceholder`              | MATCHING dư             |
| `:1686` | `classification.categoryPlaceholder` | CLASSIFICATION          |
| `:1735` | `classification.answersPlaceholder`  | CLASSIFICATION textarea |
| `:1878` | `ordering.itemsPlaceholder`          | ORDERING                |
| `:2025` | `optionPlaceholder`                  | (khối thứ hai)          |

**Đây là file rủi ro nhất Pha 2:**

- Có **save-flow flaky sẵn** (`CLAUDE.md`) — đỏ ở đó không phải của task này.
- `useOwnerFeature` ở `:66` và `useFeature(QUIZ_IMPORT_DOCX)` — nhiều nhánh gate.
- `:825` dùng `` color: `${meta.palette}.main` `` — **không đụng**, đó là địa hạt D-383.
- **D-186/D-187:** mọi ô đáp án phải giữ nút chèn công thức; **đừng** thay đổi cấu trúc khối,
  chỉ thêm nhãn. Nếu việc bọc `ModernField` làm React **remount** control thì nút công thức và
  state MathLive có thể mất — xem memory `conditional-wrapper-remounts-control-gotcha`. **Ưu
  tiên `aria-label` trên ô (Shape E) thay vì bọc thêm lớp**, và chỉ bọc `ModernField` khi đã có
  test chứng minh không remount.

- [ ] **Step 1: `Read` 11 vùng** (chia 4 lần đọc, file ~2000+ dòng)

- [ ] **Step 2: Viết test thất bại** — một test cho mỗi loại câu hỏi, dùng đúng helper của file
      test sẵn có

```tsx
it("mỗi phương án trắc nghiệm có tên riêng theo chỉ số", async () => {
  await openQuizEditor({ type: "SINGLE_CHOICE" });
  expect(screen.getByLabelText(/option 1/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/option 2/i)).toBeInTheDocument();
});

it("cặp nối trái/phải có tên riêng theo chỉ số", async () => {
  await openQuizEditor({ type: "MATCHING" });
  expect(screen.getByLabelText(/pair 1 left/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/pair 1 right/i)).toBeInTheDocument();
});

it("thêm nhãn KHÔNG làm mất nút chèn công thức (D-186)", async () => {
  await openQuizEditor({ type: "SINGLE_CHOICE" });
  expect(screen.getAllByRole("button", { name: /formula|công thức/i }).length).toBeGreaterThan(0);
});
```

- [ ] **Step 3: Chạy để thấy ĐỎ**

```bash
npx vitest run --project dom src/app/teach/components/QuizEditor
```

- [ ] **Step 4: Thêm khoá i18n** (vi + en) — số khoá chốt sau khi đọc code

- [ ] **Step 5: Áp Shape E cho 11 ô** (ưu tiên `aria-label`, không bọc thêm lớp)

- [ ] **Step 6: Xanh + full suite**

```bash
npx vitest run 2>&1 | tail -20
```

- [ ] **Step 7: Tự phản biện** — cộng: nút công thức còn không, MathLive state còn không, nhánh
      `QUIZ_IMPORT_DOCX`, và **đừng** đụng `meta.palette` (D-383)

- [ ] **Step 8: Commit**

---

## CHECKPOINT 3 — hết Pha 2

- [ ] `node design-review.local/scan-phase.mjs` → Pha 1 **và** Pha 2 về 0
- [ ] `npx vitest run` → 0 fail · `npm run lint` sạch · `npm run build` exit 0
- [ ] **Chụp màn hình** `QuizEditor` cho **ít nhất 3 loại câu hỏi** (choice, matching,
      classification) — Pha 2 **đổi hình 14 chỗ**
- [ ] Báo owner

---

## Task 15: Pha 3 — 24 ô chỉ cần `aria-label`

**Files (24 ô / 22 file — danh sách đầy đủ, đo 2026-08-12):**

Hộp tìm kiếm / toolbar (Shape E, tái dùng khoá placeholder sẵn có):
`src/app/admin/audits/page.tsx:145` · `src/app/admin/courses/CoursesToolbar.tsx:111` ·
`src/app/admin/orders/page.tsx:334` · `src/app/admin/users/UsersToolbar.tsx:108` ·
`src/app/pricing/PricingTable.tsx:515` · `src/app/teach/TeachCoursesToolbar.tsx:95` ·
`src/app/teach/classroom/components/StudentSearch.tsx:45` ·
`src/app/teach/classroom/[courseId]/students/RosterTable.tsx:289` ·
`src/app/teach/components/BankPickerDialog.tsx:163` ·
`src/components/Media/MediaLibraryPicker.tsx:176` ·
`src/components/ModernFilter/FilterChipGroup.tsx:70`

Ghi chú / thảo luận (bề mặt **HỌC SINH**):
`src/app/courses/components/LessonPane.tsx:772` ·
`src/app/courses/components/notes/CourseNotes.tsx:171` ·
`src/app/courses/components/notes/HighlightEditPopover.tsx:86` ·
`src/app/courses/components/notes/NoteCard.tsx:77` ·
`src/app/courses/components/notes/SelectionPopover.tsx:93` ·
`src/app/courses/components/DiscussionThread.tsx:109`

Ô trả lời của học sinh:
`src/app/courses/components/AssignmentQuestionField.tsx:46` ·
`src/app/courses/components/FillBlankField.tsx:349`

Còn lại: `src/app/admin/plans/PlansManager.tsx:213,226` ·
`src/app/upgrade/UpgradeForm.tsx:362` ·
`src/components/quiz/ChartInteractive/PieBuilder.tsx:188,261`

**Ba ô KHÔNG có placeholder** (`PlansManager:226`, `CourseNotes:171`, `PieBuilder:188,261`) ⇒
**cần khoá i18n mới**, `Read` để biết chúng là ô gì.

**`FillBlankField:349` là ô học sinh gõ đáp án** — D-186: ô có math dùng `MathAnswerField`
(MathLive), không phải `ModernTextField`. **Chỉ** thêm `aria-label` cho nhánh không-math; nhánh
math phải `Read` riêng. **Đừng** đổi cách so đáp án (`answerMatches`).

- [ ] **Step 1: Chia 3 commit theo bề mặt** (admin+toolbar / học sinh / còn lại) — 22 file trong
      một commit là quá lớn để review

- [ ] **Step 2: Viết test thất bại cho từng nhóm**

```tsx
// mẫu cho toolbar
it("hộp tìm kiếm khoá học của admin có tên khả truy cập", () => {
  renderWithProviders(<CoursesToolbar {...props} />);
  expect(screen.getByLabelText(/search/i)).toBeInstanceOf(HTMLInputElement);
});

// mẫu cho bề mặt học sinh
it("ô soạn ghi chú có tên khả truy cập dù không có nhãn nhìn thấy", () => {
  renderWithProviders(<NoteCard {...props} />);
  expect(screen.getByLabelText(/note/i)).toBeInTheDocument();
});
```

- [ ] **Step 3: Chạy để thấy ĐỎ** cho từng file

- [ ] **Step 4: Thêm khoá i18n mới** (vi + en) cho 3-4 ô không có placeholder

- [ ] **Step 5: Áp Shape E**

Với ô đã có placeholder là khoá i18n đọc được như tên ⇒ `aria-label={t(<khoá đó>)}`, giữ
`placeholder`. **Không** xoá `placeholder`.

- [ ] **Step 6: Xanh từng nhóm + commit từng nhóm**

- [ ] **Step 7: Tự phản biện** — cộng: **vai** — `LessonPane`/notes/`DiscussionThread` là bề mặt
      **học sinh**, và `LessonPane` nhận `isTeacher`/`canModerate`/`preview`/`isGuest`. Nhãn phải
      có ở **mọi** tổ hợp. Nói rõ đây là **3 tổ hợp prop**, không phải "phủ 4 vai" (đúng như
      D-383 đã ghi cho cùng file).

---

## Task 16: Pha 4 — 19 input MUI trần + 2 site `ModernDateTimePicker`

**Files (đo 2026-08-12, đã lọc 7 dương tính giả `FormControlLabel` và 2 thân component):**

`Checkbox` (4): `src/app/courses/components/ChoiceOptionCard.tsx:84` ·
`src/app/teach/classroom/[courseId]/students/OpenLearnersPanel.tsx:157` ·
`src/app/teach/components/BankPickerDialog.tsx:207` ·
`src/app/teach/multimedia/MediaManager.tsx:581`

`RadioGroup` (4): `src/app/teach/classroom/[courseId]/components/ClassBar.tsx:414` ·
`src/app/teach/components/classroom/OwnerTransferPanel.tsx:221` ·
`src/app/upgrade/UpgradeForm.tsx:439` · `src/components/quiz/MathInputDialog.tsx:185`

`Select` (5): `src/app/courses/components/FillBlankField.tsx:93` ·
`src/app/courses/components/MatchingField.tsx:29` ·
`src/app/teach/classroom/[courseId]/components/ClassBar.tsx:299` ·
`src/components/Auth/CourseCommunicationsSection.tsx:171` ·
`src/components/BlockEditor/extensions/CalloutNode.tsx:25`

`Slider` (4): `src/app/courses/components/CourseSettingsDialog.tsx:115` ·
`src/app/teach/components/CertAnchorEditor.tsx:235` ·
`src/components/BlockEditor/extensions/ImageNode.tsx:273` ·
`src/components/quiz/ChartInteractive/PieBuilder.tsx:45`

`TextField` (2): `src/app/teach/components/ShareCourseDialog.tsx:198` ·
`src/components/HelpGuide/HelpSearch.tsx:73`

`ModernDateTimePicker` không có tên (2): `src/app/teach/components/AssignmentConfigPanel.tsx:303`
_(đã xử ở Task 12)_ · `src/components/ModernFilter/FilterDateGroup.tsx`

**Công thức theo loại:**

- `Checkbox` đơn lẻ ⇒ `slotProps={{ input: { "aria-label": t(<khoá>) } }}`. **`Read` xác nhận**
  MUI 9 dùng `slotProps.input` (không phải `inputProps`) — `CLAUDE.md` cảnh báo MUI 9 đổi API.
  Nếu `Checkbox` nằm trong một hàng đã có nhãn văn bản, **cân nhắc `FormControlLabel`** thay vì
  `aria-label` (nhãn nhìn thấy tốt hơn nhãn ẩn) — nhưng đó là **đổi hình**, phải chụp ảnh.
- `RadioGroup` ⇒ bọc `ModernField` (nó là nhóm) **hoặc** `aria-labelledby` trỏ nhãn có sẵn.
  Ưu tiên `ModernField` nếu chưa có nhãn nhìn thấy.
- `Select` ⇒ `Read` xem có `FormControl` + `InputLabel` sẵn không. Có ⇒ nối `labelId`. Không ⇒
  `aria-label`.
- `Slider` ⇒ `aria-label` (hoặc `getAriaValueText` nếu giá trị cần đọc ra).
- `TextField` trần ⇒ `label` hoặc `aria-label` + `id`.

**Cảnh báo `ChoiceOptionCard.tsx:84`:** đây là **bề mặt học sinh**, `Checkbox` trần trong một thẻ
bấm được. **Đo trước** bằng probe (`getByRole("checkbox", { name })`) xem thẻ cha đã cấp tên
chưa. Nếu đã có ⇒ **không sửa**, ghi lại lý do. Nếu chưa ⇒ nhãn phải là nội dung phương án, và
phải qua `MathText` nếu có math (D-186) — mà `aria-label` **không render được** KaTeX, nên với ô
có math phải dùng `aria-labelledby` trỏ vào node đã render. **Nếu bí ⇒ dừng, hỏi owner.**

**Cảnh báo `FillBlankField:93` và `MatchingField:29`:** bề mặt **học sinh**, và là `Select` cho
đáp án. Nhãn phải có chỉ số ô trống / cặp nối, không phải một tên chung.

- [ ] **Step 1: Chia commit theo loại control** (5 commit: Checkbox / RadioGroup / Select /
      Slider / TextField+DTP)

- [ ] **Step 2–6 cho từng loại:** `Read` site → probe nếu chưa chắc API → test ĐỎ → khoá i18n →
      sửa → XANH → tự phản biện → commit

- [ ] **Step 7: Kiểm tổng**

```bash
node design-review.local/scan-raw.mjs   # "THAT SU khong co ten" phải về 0 (trừ 2 thân component)
node design-review.local/scan-dtp.mjs   # "KHONG co ten" phải về 0
```

---

## CHECKPOINT 4 — hết Pha 4

- [ ] Cả 3 script quét về 0 (trừ dương tính giả đã ghi)
- [ ] `npx vitest run` 0 fail · lint sạch · build exit 0
- [ ] **Chụp màn hình** mọi chỗ Pha 4 đổi hình
- [ ] Báo owner

---

## Task 17: Pha 5 — cổng chống hồi quy

**Files:**

- Create: `scripts/check-input-labels.ts`
- Create: `scripts/check-input-labels.test.ts` _(project `unit`)_
- Modify: `package.json` (thêm script `check:input-labels`)

**Interfaces:**

- Produces: `export function findUnnamedInputs(files: { path: string; source: string }[]): Finding[]`
  với `type Finding = { path: string; line: number; tag: string }`. **Nhận nội dung file làm tham
  số**, không tự đọc đĩa — như vậy test được mà không cần fixture trên đĩa.
- `export const ALLOWLIST: { path: string; line?: number; why: string }[]`

**Ba rủi ro của chính cổng này (spec §2.8) phải được mã hoá, không im lặng:**

1. Dương tính giả `FormControlLabel control={<Checkbox/>}` ⇒ **loại trừ tường minh**, có comment.
2. Thân component (`ModernTextField/index.tsx`, `AuthTextField.tsx`) ⇒ loại trừ tường minh.
3. Cân dấu ngoặc **không phải** parser AST ⇒ ghi rõ giới hạn trong JSDoc đầu file.

- [ ] **Step 1: Viết test thất bại**

`scripts/check-input-labels.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { findUnnamedInputs } from "./check-input-labels";

const at = (source: string) => findUnnamedInputs([{ path: "x.tsx", source }]);

describe("findUnnamedInputs", () => {
  it("bắt ModernTextField không có tên", () => {
    expect(at(`<ModernTextField value={v} onChange={f} />`)).toHaveLength(1);
  });

  it("bỏ qua ô có label", () => {
    expect(at(`<ModernTextField label="A" value={v} />`)).toHaveLength(0);
  });

  it("bỏ qua ô có aria-label", () => {
    expect(at(`<ModernTextField aria-label="A" value={v} />`)).toHaveLength(0);
  });

  it("KHÔNG lẫn aria-labelledby thành thiếu tên", () => {
    expect(at(`<ModernTextField aria-labelledby="x" />`)).toHaveLength(0);
  });

  it("bỏ qua Checkbox bọc trong FormControlLabel — dương tính giả đã đo", () => {
    expect(
      at(`<FormControlLabel label="A" control={<Checkbox checked={c} onChange={f} />} />`),
    ).toHaveLength(0);
  });

  it("vẫn bắt Checkbox trần", () => {
    expect(at(`<Checkbox checked={c} onChange={f} />`)).toHaveLength(1);
  });

  it("không lẫn tên thẻ dài hơn: ModernTextFieldFoo không phải ModernTextField", () => {
    expect(at(`<ModernTextFieldFoo />`)).toHaveLength(0);
  });

  it("đếm đúng số dòng", () => {
    expect(at(`\n\n<Checkbox />`)[0].line).toBe(3);
  });

  it("sx chứa dấu > không làm hỏng việc tìm mép thẻ", () => {
    expect(
      at(`<ModernTextField sx={{ "&>div": { m: 1 } }} onChange={(e) => f(e)} />`),
    ).toHaveLength(1);
  });

  it("bắt được nhiều thẻ trong một file", () => {
    expect(at(`<Checkbox />\n<Slider />\n<RadioGroup />`)).toHaveLength(3);
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run --project unit scripts/check-input-labels.test.ts
```

Kỳ vọng: `Cannot find module './check-input-labels'`.

- [ ] **Step 3: Viết `scripts/check-input-labels.ts`**

Chuyển logic đã dùng ở `design-review.local/scan-labels.mjs` + `scan-fcl.mjs` thành module có
kiểu. **Không dùng escape regex trong string literal viết bằng heredoc** — dùng `Edit`/`Write`
để tạo file này, không dùng `cat <<EOF`.

Khung (điền đủ khi viết, đây là hợp đồng kiểu, không phải placeholder):

```ts
/**
 * check-input-labels — cổng chống hồi quy cho Đ-7 (D-384).
 *
 * GIỚI HẠN ĐÃ BIẾT, đọc trước khi tin kết quả: đây là bộ quét văn bản cân dấu
 * ngoặc, KHÔNG phải parser AST. Nó có thể sai với JSX lạ (spread điều kiện,
 * thẻ sinh động). Hai lớp dương tính giả đã đo và được loại trừ tường minh
 * bên dưới; gặp lớp thứ ba thì THÊM loại trừ có comment, đừng nới cổng.
 */
export type Finding = { path: string; line: number; tag: string };

export const WATCHED_TAGS = [
  "ModernTextField",
  "TextField",
  "Select",
  "RadioGroup",
  "Slider",
  "Checkbox",
] as const;

/** Site cố ý không có tên. Mỗi dòng PHẢI có `why`. */
export const ALLOWLIST: { path: string; line?: number; why: string }[] = [
  {
    path: "src/components/ModernTextField/index.tsx",
    why: "thân component: label đến từ caller qua spread, không phải call site",
  },
  {
    path: "src/components/Auth/AuthTextField.tsx",
    why: "preset mỏng của ModernTextField: label đến từ caller",
  },
];

export function findUnnamedInputs(files: { path: string; source: string }[]): Finding[] {
  /* … */
}
```

- [ ] **Step 4: Chạy để thấy XANH**

```bash
npx vitest run --project unit scripts/check-input-labels.test.ts
```

- [ ] **Step 5: Thêm CLI + script npm**

Thêm phần `main` vào `check-input-labels.ts` (đọc `src/**/*.tsx` trừ `.test.`, in kết quả, exit 1
khi có finding ngoài allowlist). **`Read` `package.json` và một script `scripts/*.ts` sẵn có** để
bắt chước cách chạy (`tsx`?) và cách import `server-only`/dotenv nếu cần — memory
`server-only-and-dotenv-in-tsx-scripts` nói script `tsx` import `src/lib` cần setup riêng; script
này **không** import `src/lib` nên không cần, nhưng phải xác nhận.

`package.json`:

```json
    "check:input-labels": "tsx scripts/check-input-labels.ts",
```

- [ ] **Step 6: Chạy cổng lên repo thật — phải XANH**

```bash
npm run check:input-labels
```

Nếu còn finding ⇒ **đó là ô Pha 1–4 bỏ sót**, sửa ô đó. **Đừng** thêm vào allowlist để làm xanh.

- [ ] **Step 7: Chứng minh cổng ĐỎ được**

Tạm thêm `<Checkbox checked onChange={() => {}} />` vào một file `.tsx` bất kỳ trong `src/` →
chạy cổng → **phải ĐỎ** → hoàn nguyên. Không có bước này thì chưa chứng minh được cổng hoạt động
(memory `assertions-that-can-never-fail`).

- [ ] **Step 8: Commit**

```bash
git branch --show-current
git checkout -- next-env.d.ts 2>/dev/null || true
npx prettier --write scripts/check-input-labels.ts scripts/check-input-labels.test.ts package.json
git add scripts/check-input-labels.ts scripts/check-input-labels.test.ts package.json
git commit -F - <<'MSG'
feat(scripts): cổng chống hồi quy cho tên khả truy cập của input — Đ-7 pha 5

Đỏ khi có ModernTextField/TextField/Select/RadioGroup/Slider/Checkbox mới
không có label/aria-label/aria-labelledby. Đã chứng minh cổng ĐỎ được
bằng cách tạm thêm một Checkbox trần.

Hai lớp dương tính giả đã đo được mã hoá thành loại trừ tường minh, mỗi
dòng allowlist có `why`: Checkbox bọc FormControlLabel (7 chỗ, có nhãn
thật) và thân component nhận label qua spread (2 chỗ).

Ghi rõ giới hạn trong JSDoc: đây là bộ quét cân dấu ngoặc, KHÔNG phải
parser AST.
MSG
```

---

## Task 18: Đóng phiên — Decision Log + memory

**Files:**

- Modify: `docs/changelogs.html` (đuôi `DECISIONS[]`)
- Modify: `docs/superpowers/specs/2026-08-12-field-label-a11y-design.md` (nếu code lệch spec)
- Modify (ngoài repo): `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\`

- [ ] **Step 1: Thêm entry `D-384`**

`Edit` đuôi `];` của `docs/changelogs.html`. **Không đọc cả file** (~100k token). **KHÔNG chạy
prettier lên file này** (D-381).

Nội dung phải có: số đo thật (bao nhiêu ô, bao nhiêu file), **hai bug đo bằng probe**
(`ModernField` không nối nhãn; `ModernDateTimePicker` tên bất định theo giá trị), vi phạm D-219,
bán kính `subtitle2` 39 chỗ, và **những thứ cố ý KHÔNG làm** (26 `sx` dư, 12 `useFeature` chưa
đối chiếu, `ModernHelpTooltip` default `ariaLabel` tiếng Anh cứng).

- [ ] **Step 2: Xác minh mảng vẫn parse**

```bash
node design-review.local/check-changelog.mjs
```

Kỳ vọng: `parse OK`, số entry +1, `D-384` ở cuối. (`D-08` trùng id và `D-251` thiếu `tags` là nợ
**có từ trước**, không phải do đợt này.)

- [ ] **Step 3: Cập nhật spec nếu code lệch** — chỗ nào thi hành khác spec thì sửa spec cho khớp
      code, đừng để docs lệch

- [ ] **Step 4: Ghi memory ngoài repo**

Tạo/sửa file topic + thêm **một dòng** vào `MEMORY.md`. Ghi cái **không suy ra được từ repo**:
mốc tiến độ, quyết định của owner (5 lần chốt trong phiên), gotcha mới (bẫy heredoc ăn dấu `\`,
`/tmp` của Node, `next-env.d.ts` tự lật), và **thứ đã thử mà sai**.

**Credentials:** hỏi owner trước khi ghi mật khẩu vào file — đó là đánh đổi bảo mật thuộc quyền
owner, không phải quyền agent.

- [ ] **Step 5: Commit**

```bash
git branch --show-current
git add docs/changelogs.html docs/superpowers/specs/2026-08-12-field-label-a11y-design.md
git commit -F - <<'MSG'
docs(changelog): D-384 hợp nhất nhãn trường & tên khả truy cập (Đ-7)
MSG
```

- [ ] **Step 6: Báo owner tổng kết** — số đo trước/sau, ảnh chụp, mọi rủi ro còn mở, và nói rõ
      cái gì **chưa** kiểm được

---

## Self-review của plan này

**Spec coverage:**

| Spec                                                                   | Task                           |
| ---------------------------------------------------------------------- | ------------------------------ |
| §2.1 hai idiom                                                         | 3, 4, 7–16                     |
| §2.2 ba prop `hint` + `labelVariant`                                   | 3, 4, 5                        |
| §2.3 vá `ModernField`                                                  | 4                              |
| §2.4 khai `subtitle2` (+ type, + bán kính 39 chỗ)                      | 2                              |
| §2.5 hàng lặp có chỉ số                                                | 7 (Shape D), 9, 10, 12, 13, 14 |
| §2.6 khoá i18n                                                         | 8, 9, 10, 12, 13, 14, 15, 16   |
| §2.7 ô không cần nhãn nhìn thấy                                        | 15                             |
| §2.8 cổng chống hồi quy + 3 rủi ro của nó                              | 17                             |
| §3 vá D-219                                                            | 6                              |
| §4 chia pha                                                            | Checkpoint 1–4                 |
| §5 test + kiểm bằng mắt                                                | mỗi task; Task 1 chốt khả thi  |
| §6 ngoài phạm vi                                                       | Task 18 Step 1                 |
| **Ngoài spec:** `ModernDateTimePicker` (owner duyệt sau khi viết spec) | **5**, 16                      |

**Chỗ plan này CỐ Ý không có code literal:** worklist Pha 3 (24 ô) và Pha 4 (19 ô) cho **danh
sách `file:line` đầy đủ + công thức theo loại**, không cho 43 khối code. Lý do: mỗi site cần
`Read` để biết nó là `Select` trong `FormControl` hay trần, là bề mặt học sinh hay giáo viên —
viết code trước khi đọc **chính là bịa code**, thứ `CLAUDE.md` cấm. Công thức + danh sách là đặc
tả đủ; bước `Read` là bắt buộc trong từng task.

**Số khoá i18n mới:** plan cố ý **không** chốt tổng số. Từng task chốt sau khi `Read`. Ước lượng
ở đây sẽ là con số bịa.
