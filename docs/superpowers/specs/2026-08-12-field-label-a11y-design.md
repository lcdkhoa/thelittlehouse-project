# Hợp nhất nhãn trường & tên khả truy cập (Đ-7)

- **Ngày:** 2026-08-12
- **Nhánh:** `feat/field-labels-a11y` (tách từ `master` **sau khi** merge `docs/d382-ui-ux-audit`
  và `feat/lesson-type-colors` vào `master` — owner chốt cùng ngày; merge commit `bf3fcb1f`,
  xung đột duy nhất ở đuôi `DECISIONS[]` đã giữ cả `D-382` và `D-383` theo thứ tự ID).
- **Nguồn gốc:** phát hiện **Đ-7** của đợt rà UI/UX **D-382**. Owner chốt phạm vi rộng hơn đề
  bài gốc: **toàn bộ** ô thiếu tên khả truy cập, không chỉ 49 chỗ `FieldLabel`.
- **Decision Log dự kiến:** `D-384` (master đang ở `D-383`).

---

## 1. Vấn đề

Mọi số dưới đây đo ngày 2026-08-12 trên `master` sau merge, bằng **hai đường độc lập**
(grep thô + script phân tích khối thuộc tính JSX) cho ra cùng kết quả ở các số tổng.

### 1.1 Nhãn trường không phải nhãn

`FieldLabel` (`src/components/ModernFormDrawer/index.tsx:116`) — component nhãn của **mọi**
drawer soạn bài — dựng một `Typography variant="subtitle2"` trần:

```tsx
<Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mb: 0.75 }}>
  <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
```

Không `component="label"`, không `htmlFor`. Nó **nhìn** như nhãn nhưng không nối với ô nào.
**49 chỗ** dựng nó (`grep "<FieldLabel"` = 52, trừ 3 chỗ trong `index.test.tsx`), trải 6 file:
`AssignmentConfigPanel` 12 · `CourseEditor` 12 · `LessonEditor` 12 · `BankManager` 5 ·
`SubmissionsManager` 4 · `MediaManager` 4.

### 1.2 Nợ rộng hơn Đ-7 mô tả — 106 ô, không 49

| Nhóm                                          | Ô       | Ghi chú                                                                                   |
| --------------------------------------------- | ------- | ----------------------------------------------------------------------------------------- |
| 6 file dùng `FieldLabel`                      | **49**  | 40 ô có `FieldLabel` ngay trên; **9 ô không có nhãn nào**                                 |
| `QuizEditor` (11) + `ChartQuestionFields` (3) | **14**  | dùng `Typography variant="caption"` trần làm nhãn giả                                     |
| 22 file còn lại                               | **24**  | hộp tìm kiếm, popover ghi chú, toolbar admin ⇒ cần `aria-label`, không cần nhãn nhìn thấy |
| **`ModernTextField` — tổng**                  | **87**  | trên **191** ô `ModernTextField` toàn repo (loại `.test.`)                                |
| Input MUI trần                                | **19**  | 5 `Select` · 4 `RadioGroup` · 4 `Slider` · 4 `Checkbox` · 2 `TextField`                   |
| **TỔNG**                                      | **106** | ~38 file                                                                                  |

Luật **báo lỗi form 3 tầng (D-317/D-318)** đòi `id` để `useFormErrors` focus/scroll tới ô sai và
để MUI nối `aria-describedby` (`TextField.js:137`). **Không có `id` ⇒ tầng 1 của luật đó không
chạy được.**

> **ĐÍNH CHÍNH (2026-08-12, lúc thi hành Task 5).** Bản đầu viết "**chỉ 5 ô trong toàn repo có
> `id=`**". **Sai nặng, và sai vì công cụ đo.** Script quét đọc khối thuộc tính JSX bằng regex nên
> **không thấy prop đến qua spread**. Sự thật: `useFormErrors.fieldProps(name)` trả
> `{ id, error, helperText }` (`src/hooks/useFormErrors.ts:178-186`) và được spread ở **48** chỗ
> trên **13** file — 15 chỗ vào `ModernTextField`, 6 vào `ModernField`, 3 vào `TextField` trần, 3
> vào `FieldLabel`, 1 vào `GroupCard`. Bắt được là nhờ đo trong **browser thật**: `/account` có một
> `ModernDateTimePicker` mà script báo "0 chỗ có id", nhưng DOM thật cho
> `id="profile-dateOfBirth"` — nó đến từ `{...fieldProps("dateOfBirth")}`.
>
> **Con số 87 ô thiếu TÊN thì vẫn đúng**: đã kiểm lại, chỉ **3 / 87** ô dùng spread (đều ở
> `MediaManager`, dòng 958/975/1011) và `fieldProps` **không** cấp `label` ⇒ chúng vẫn thiếu tên
> thật, chỉ là chúng đã có `id`. Bài học: **một script regex không thấy được spread — đừng phát
> biểu về prop nào có thể đến từ spread mà chưa đối chiếu DOM thật.**

**Hai dương tính giả đã lọc, ghi ra để phiên sau đừng đếm lại:**

- 7 `Checkbox` bị script gắn cờ **thật ra có nhãn** — chúng nằm trong
  `<FormControlLabel control={<Checkbox/>} label=…>`.
- `AuthTextField.tsx:15` và `ModernTextField/index.tsx:100,176` là **thân component**, nơi
  `label` đến từ caller qua spread — không phải call site.

### 1.3 Bốn idiom nhãn, hai trong bốn không nối được

| Idiom                                    | variant                   | cỡ                 | weight  | màu              | dùng ở                   | nối AT?             |
| ---------------------------------------- | ------------------------- | ------------------ | ------- | ---------------- | ------------------------ | ------------------- |
| `FieldLabel`                             | `subtitle2` **chưa khai** | 14px (default MUI) | 600     | `text.primary`   | 49                       | **không**           |
| `Typography variant="caption"` trần      | `caption`                 | 13px               | 600     | tuỳ chỗ          | 14                       | **không**           |
| `ModernField`                            | `caption`                 | 13px               | 600     | `text.secondary` | 6                        | **không** (xem 1.4) |
| `ModernTextField labelPlacement="above"` | `caption`                 | 13px               | **500** | `text.secondary` | 1 thật (`AuthTextField`) | **có**              |

`subtitle2` **không được khai** trong `buildTypography` (`src/styles/theme.ts:57-176` khai
`subtitle1` ở `:134`, không có `subtitle2`) ⇒ giá trị của nó là default MUI, **ngoài quyền điều
khiển của skin**.

> **ĐÍNH CHÍNH (2026-08-12, lúc thi hành).** Bản đầu viết "hỏng là **cỡ + tracking**". **Sai** —
> đo bằng probe: `fontSize` đã đúng **`0.875rem`**, `fontFamily` đã đúng font skin (MUI trộn
> `typography.fontFamily` vào mọi variant), và **không có `letterSpacing`** nào. Thứ thật sự lệch
> chỉ là **`fontWeight` 500** (trong khi 26/39 call site cưỡng chế 600) và **`lineHeight` 1.57**.
> Xem bảng bán kính ảnh hưởng ở §2.4.

### 1.4 `ModernField` cũng không nối nhãn — đo được, không suy

`ModernField/index.tsx:43` đặt `htmlFor={id}`, còn `:58` đặt chính `id` đó lên
`<Box role="group">` — tức lên một `div`. Theo HTML, control được nhãn hoá phải là một
_labelable element_; `div` không phải.

Đây là component mà `CLAUDE.md` **chỉ định** cho field phi-input. Vì suy từ spec là chưa đủ,
đã dựng probe test và chạy thật:

```
getByLabelText("Group label")
  → THREW: Found a label with the text of: Group label, however the element associated
    with this label (<div />) is non-labellable
    [https://html.spec.whatwg.org/multipage/forms.html#category-label].
    If you really need to label a <div />, you can use aria-label or aria-labelledby instead.

group.getAttribute("aria-labelledby") → null
group.getAttribute("aria-label")      → null
getByRole("group", { name: "Group label" }) → NO MATCH
```

Ca đối chứng (`<label htmlFor>` trỏ vào `<input id>`) trả về `INPUT` đúng như mong đợi ⇒ probe
có hiệu lực, không phải xanh-rỗng.

**Kết luận đo được:** nhãn của `ModernField` hiện **không** nối với group, và **jsdom bắt được
lỗi này** ⇒ viết được test đỏ trước. Test hiện có (`ModernField/index.test.tsx`) chỉ dùng
`getByText`, nên chưa bao giờ khẳng định sự liên kết — đúng khuôn "assertion không bao giờ đỏ
được".

### 1.5 Ràng buộc: 20 chỗ đang dùng tooltip `hint`

**20 / 49** chỗ `FieldLabel` truyền `hint=` (render `ModernHelpTooltip variant="info" bare`).
`ModernTextField`, `ModernField`, `ModernDateTimePicker` **đều không có** prop `hint`. Không
thể chuyển sang `helperText`: `helperText` là kênh của **tầng 1 báo lỗi** (D-317/318), dồn
tooltip vào đó sẽ tranh chỗ với thông báo lỗi.

---

## 2. Giải pháp

### 2.1 Hai idiom, không bốn

| Loại ô                                                                                                                                                              | Đi qua                                  | Nối AT bằng                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------ |
| Input **labelable** (`ModernTextField`, `ModernDateTimePicker`, `TextField`/`Select` trần)                                                                          | prop `label` + `labelPlacement="above"` | `<label htmlFor>` → `id` (tự sinh `useId` nếu caller không truyền) |
| **Nhóm** phi-labelable (`ToggleButtonGroup`, `RadioGroup`, `Slider`, chip group, `CourseAccentPicker`, `VisibilitySelector`, danh sách outcomes / options / rubric) | `ModernField`                           | `aria-labelledby` trên `role="group"`                              |

`FieldLabel` bị **xoá** khỏi `ModernFormDrawer` ở cuối Pha 1 (cùng dòng export và 3 test của
nó). `Typography variant="caption"` làm nhãn giả bị thay ở Pha 2.

### 2.2 Ba prop mới (owner đã duyệt 2026-08-12)

```ts
// ModernTextField
hint?: string;                          // ModernHelpTooltip cạnh nhãn; chỉ có nghĩa khi labelPlacement="above"
labelVariant?: "field" | "compact";     // "field" (mặc định MỚI): subtitle2 14px/600/text.primary
                                        // "compact": 13px/500/text.secondary — giữ nguyên look D-328
// ModernField
hint?: string;
// ModernDateTimePicker
hint?: string;
```

`labelVariant` **buộc phải là prop**, không làm được bằng `sx`: `withLabelAbove`
(`ModernTextField/index.tsx:71-96`) đưa `sx` của caller xuống `<TextField>` bên trong, còn
`Box` bọc ngoài và `Typography` nhãn **không nhận** style nào từ caller. Đã đọc thân hàm, không suy.

`AuthTextField` (`src/components/Auth/AuthTextField.tsx:13-30`) — vốn đã là preset mỏng của
`ModernTextField` — thêm `labelVariant="compact"` để bề mặt auth D-328 **không đổi**.

### 2.3 Vá bug `ModernField` (test đỏ trước)

- `Typography component="label" htmlFor={id}` → `component="span"` mang `id={labelId}`.
- `<Box role="group">` nhận `aria-labelledby={labelId}` (chỉ khi có `label`).
- `htmlFor` bị bỏ hẳn — một `<label>` trỏ vào `div` không chỉ vô hiệu mà còn làm
  `getByLabelText` ném lỗi, tức nó **chặn** cách test đúng.
- Giữ nguyên `aria-describedby` cho `helperText` (đang đúng).

Thứ tự bắt buộc: viết test `getByRole("group", { name })` **thấy đỏ trước**, rồi mới sửa.

### 2.4 Khai `subtitle2` vào `buildTypography`

```ts
subtitle2: { fontFamily: body, fontSize: "0.875rem", fontWeight: 600, lineHeight: 1.5 },
```

Đây là bậc **còn thiếu** của thang skin, không phải bậc mới bịa ra: `FieldLabel` đã dùng
`subtitle2` từ trước, chỉ là nó rơi về default MUI. Khai xong thì:

- 49 nhãn `/teach` **giữ nguyên hình** (14px/600/`text.primary`).
- 6 chỗ `ModernField` đổi 13→14px, `text.secondary`→`text.primary`.
- `AuthTextField` **không đổi** (đi đường `labelVariant="compact"`).

Owner chọn phương án này (đánh dấu (iii) khi chốt) chính vì nó dồn thay đổi thị giác vào 6 chỗ
thay vì 49.

**Thay đổi type bắt buộc:** `TypographyConfig` (`src/styles/theme.ts:20-41`, `subtitle1` ở `:35`) khai `subtitle1`
nhưng **không** khai `subtitle2` ⇒ phải thêm `subtitle2: TypographyVariant;` vào type, nếu không
`buildTypography` lỗi biên dịch. Không cần module augmentation: `subtitle2` là variant **sẵn có**
của MUI (khác `body3`/`caption1..3`, là variant riêng của repo, đã augment ở `theme.ts:390`).

**Bán kính ảnh hưởng — đo được, rộng hơn Đ-7 và owner đã duyệt ((α), 2026-08-12):**
`variant="subtitle2"` được dùng ở **39 chỗ** khắp app, không chỉ trong `FieldLabel`.

| Thuộc tính      | Đổi                                 | Số chỗ bị ảnh hưởng                                          |
| --------------- | ----------------------------------- | ------------------------------------------------------------ |
| `fontWeight`    | 500 → 600                           | **13** (26 chỗ đã tự đè `fontWeight` trong `sx` ⇒ không đổi) |
| `lineHeight`    | 1.57 → 1.5                          | 38 (nhẹ)                                                     |
| `fontSize`      | **không đổi** — đã là `0.875rem`    | 0                                                            |
| `letterSpacing` | **không đổi** — vốn đã không có     | 0                                                            |
| `fontFamily`    | **không đổi** — vốn đã là font skin | 0                                                            |

> **ĐÍNH CHÍNH bản đầu của mục này (2026-08-12, lúc thi hành Task 2).** Bản đầu viết
> "`letterSpacing` 0.00714em → 0, 37 chỗ" và ngụ ý `fontFamily` đang sai. **Cả hai là suy từ trí
> nhớ về default MUI, không phải đo — và đo ra thì sai.** Giá trị `subtitle2` thật, in ra bằng
> probe test:
>
> ```
> { fontFamily: "var(--font-bevn), 'Be Vietnam Pro', …",
>   fontWeight: 500, fontSize: "0.875rem", lineHeight: 1.57 }
> ```
>
> Tức MUI đã trộn `typography.fontFamily` của skin vào **mọi** variant, và bản `subtitle2` mặc
> định trong MUI 9 ở theme này **không mang `letterSpacing`**. Nên "hỏng là cỡ + tracking" ở §1.3
> cũng sai: `fontSize` đã đúng 14px và không có tracking lạ. **Thứ duy nhất `subtitle2` thiếu là
> nó không nằm trong `TypographyConfig`, nên skin không điều khiển được nó** — và `fontWeight` 500
> lệch với ý định thật của codebase (26/39 chỗ cưỡng chế 600). Đó vẫn là lý do đủ để khai, nhưng
> lý do **hẹp hơn** bản đầu tuyên bố.
>
> Hệ quả cho test: trong 4 test viết cho Task 2, chỉ **2** đỏ được (`fontWeight`, và test lặp qua
> 3 skin). Hai test kia (`fontFamily`, `letterSpacing`) **xanh sẵn** ⇒ chúng là chốt hồi quy, **không
> phải** bằng chứng cho thay đổi này. Ghi rõ để phiên sau đừng đọc chúng như bằng chứng.

Căn cứ chọn 600 chứ không 500: **26 / 39** chỗ đã cưỡng chế `fontWeight: 600` bằng `sx` ⇒ 600 là
ý định thực tế của codebase, và khai nó ở thang làm 13 chỗ lạc nhịp hội tụ về. Hệ quả phụ: 26
`sx={{ fontWeight: 600 }}` kia trở thành **dư thừa** — **không** dọn ở đợt này (ngoài phạm vi,
xem §6), nhưng ghi lại làm nợ có địa chỉ.

13 chỗ đổi weight, liệt kê để pha kiểm bằng mắt biết chỗ mà soi: `admin/orders/page.tsx:372` ·
`ResetProgressDialog.tsx:105,114` · `AssignmentConfigPanel.tsx:359,611` · `CertAnchorEditor.tsx:230` ·
`CertificateSettings.tsx:322` · `AnnouncementsManager.tsx:235` · `CourseEditor.tsx:2960,3144` ·
`SubmissionsManager.tsx:590,618` · `QuestionTypeDialog.tsx:92`.

### 2.5 Hàng lặp trong group cần tên có số thứ tự

Ba chỗ là **danh sách hàng** dưới một nhãn group duy nhất:

- `CourseEditor.tsx:1028` nhãn `teach.fields.outcomes` → mỗi hàng `ModernTextField:1039`
- `BankManager.tsx:756` nhãn `teach.bank.options` → mỗi hàng `:776`
- `AssignmentConfigPanel.tsx` khối rubric → 3 ô mỗi hàng (`:646/:652/:658`)

Nếu mọi hàng nhận **cùng** một tên thì người dùng screen reader không phân biệt được hàng 2
với hàng 5. Quy tắc: group đi qua `ModernField`, **từng hàng** nhận `aria-label` có chỉ số
(ví dụ `t("teach.fields.outcomeItem", { n: i + 1 })`). Đây là lý do 9 ô "không có nhãn nào"
ở Pha 1 **không** phải chỉ thiếu nhãn — chúng thiếu một _khuôn đặt tên_.

### 2.6 Khoá i18n

9 ô Pha 1 không có nhãn nào, cộng 24 ô Pha 3, cộng 19 ô Pha 4 đều cần chuỗi. Quy tắc:

- Chuỗi hiện có **đọc được như một nhãn** ⇒ tái dùng (ví dụ `teach.assignment.criterionTitle`).
- Chuỗi hiện có là `…Placeholder` / gợi ý ⇒ **thêm khoá nhãn mới**, vì "Nhập tên tiêu chí…"
  không phải một cái tên.
- Mọi khoá mới khai **cả `vi` và `en`**.
- Số khoá mới **chốt từng chỗ ở bước plan kèm bằng chứng**, không ước lượng ở đây.

### 2.7 Ô không cần nhãn nhìn thấy (Pha 3)

24 ô còn lại phần lớn là hộp tìm kiếm và ô soạn ghi chú nội tuyến, nơi một nhãn nhìn thấy sẽ
phá layout có chủ đích. Chúng nhận `aria-label` (+ `id` khi ô đó tham gia luật lỗi form).
`placeholder` **không** được coi là tên: nó biến mất khi người dùng gõ.

### 2.8 Cổng chống hồi quy (owner đã duyệt)

Một test ở project `unit` quét source theo đúng logic script đo của spec này, đỏ khi xuất hiện
`ModernTextField` / `Select` / `RadioGroup` / `Slider` mới không có `label`/`aria-label`/
`aria-labelledby`, kèm allowlist tường minh cho ca cố ý.

**Rủi ro của chính cổng này, nói trước:** (a) nó là file mới **có logic** ⇒ tự nó phải có test;
(b) allowlist là chỗ dễ bị nới cho xanh — mỗi dòng allowlist phải có comment nêu lý do; (c) nó
đọc source bằng cân dấu ngoặc, không phải parser AST, nên có thể sai với JSX lạ — đã biết 2 lớp
dương tính giả (mục 1.2) và phải mã hoá chúng thành loại trừ tường minh, không phải im lặng bỏ qua.

---

## 3. Sửa kèm: vi phạm D-219 ở `AssignmentConfigPanel` (owner đã duyệt gộp)

Đo được:

- Server `src/app/api/lessons/[id]/assignment/route.ts:62`
  → `requireFeatureForTier(ctx.ownerTier, FEATURES.GRADING_RUBRIC)` — giải trên tier **chủ khoá**.
- Client `src/app/teach/components/AssignmentConfigPanel.tsx:84`
  → `useFeature(FEATURES.GRADING_RUBRIC)` — giải trên tier **actor**.

Đúng ca D-219: co-teacher lệch tier với chủ khoá thấy sai ổ khoá (mở rồi 403 khi lưu, hoặc khoá
dù server sẽ nhận). Vá bằng `useOwnerFeature` — khả thi vì `AssignmentConfigPanel` nằm dưới
`src/app/teach/lessons/[id]/page.tsx:72`, đã bọc `OwnerEntitlementProvider`.

Lý do gộp vào đợt này chứ không tách: `canRubric` quyết định **nhánh render** của 3 ô rubric mà
Pha 1 phải gắn nhãn — sửa nhãn mà không sửa gate thì test nhánh mở đứng trên tiền đề sai.

Cần **test đỏ trước** (co-teacher tier khác chủ khoá).

---

## 4. Chia pha

| Pha | Nội dung                                                                                 | Ô   | Đổi hình                                                           |
| --- | ---------------------------------------------------------------------------------------- | --- | ------------------------------------------------------------------ |
| 0   | Khai `subtitle2` (+ type); 3 prop `hint`; `labelVariant`; vá bug `ModernField`; vá D-219 | 0   | 6 chỗ `ModernField` + **13 chỗ `subtitle2`** weight 500→600 (§2.4) |
| 1   | 6 file `FieldLabel` → xoá `FieldLabel` khỏi `ModernFormDrawer` ở cuối pha                | 49  | không                                                              |
| 2   | `QuizEditor` (11) + `ChartQuestionFields` (3)                                            | 14  | có, 14 chỗ                                                         |
| 3   | 24 ô chỉ cần `aria-label`                                                                | 24  | không                                                              |
| 4   | 19 input MUI trần                                                                        | 19  | có, chỗ thêm nhãn nhìn thấy                                        |
| 5   | Cổng chống hồi quy + test của nó                                                         | 0   | không                                                              |

Mỗi pha là một commit riêng, giữ `lint` + `build` xanh và full suite xanh trước khi sang pha sau.

---

## 5. Test

- **Pha 0:** dom test cho từng prop mới (`hint` render tooltip; `labelVariant="compact"` giữ
  13px/500). Bug `ModernField` và bug D-219: **test đỏ trước**, phải thấy đỏ rồi mới sửa.
- **Pha 1–4:** mỗi file sửa ⇒ assert bằng `getByLabelText` (ô labelable) hoặc
  `getByRole("group", { name })` (nhóm). Assert **hành vi quan sát được**, không assert lời gọi mock.
- **Nhánh chế độ phải phủ:** `preview` (`AssignmentConfigPanel`), `!isOwner` → `disabled`
  (`CourseEditor`), và **nhánh tier mở** `canRubric` (3 ô rubric chỉ render khi mở).
- **Giới hạn D-213 nói rõ, không nhận vơ:** việc "có nhãn hay không" ở các component này
  **không rẽ theo vai** student / teacher-owner / co-teacher / admin. Cái rẽ theo vai là **gate
  tier** ở mục 3, và chỉ chỗ đó được tính là phủ vai. Các pha còn lại phủ **nhánh chế độ**, và
  spec này gọi đúng tên như vậy.
- Ngưỡng ~70% coverage trên code mới (D-234). **Không** hạ `coverage-baseline.json` hay floor
  trong `vitest.config.ts`.
- Đặt file test đúng project: `src/**/*.test.ts` → `unit`; `src/{components,app,contexts,hooks,themes}/**/*.test.tsx`
  → `dom`. Khớp không project nào thì **im lặng không chạy**.

### Kiểm bằng mắt

Owner đã cấp tài khoản dev (giáo viên gói ultra + học sinh) ngày 2026-08-12 ⇒ Pha 2 và Pha 4
(33 chỗ đổi hình) **phải chụp màn hình thật**, không chỉ dựa vào test. `curl` 200 không chứng
minh trang nhìn được. Credentials **không** được đưa vào repo — không vào spec, plan, commit,
hay test fixture.

---

## 6. Ngoài phạm vi (ghi ra để thành nợ có địa chỉ)

1. **13 `useFeature` trong `/teach`** — chỉ 1 (`GRADING_RUBRIC`) được đối chiếu với server ở đợt
   này và ra vi phạm. 12 chỗ còn lại **chưa đo**: `QUIZ_IMPORT_DOCX` ×2, `INTERACTIVE_CHART`,
   `COURSE_CERTIFICATE`, `ANNOUNCEMENT_EMAIL`, `LIVE_SESSIONS`, `CUSTOMIZE_APPEARANCE` ×2,
   `COURSE_BACKUP_RESTORE`, `GRADEBOOK_EXPORT`, `AUTOSAVE`, `QUIZ_PROCTORING`. Tỉ lệ
   `useFeature` 13 / `useOwnerFeature` 7 ⇒ đáng một audit riêng. **Không suy ra là 12 chỗ kia
   đều sai** — mỗi chỗ phải đối chiếu server trước khi kết luận.
2. `Radio` trần (chưa quét — chỉ quét `RadioGroup`), `Autocomplete` (0 chỗ), và mọi input trong
   `docs/` hay `design-review.local/`.
3. **26 chỗ `sx={{ fontWeight: 600 }}` trên `variant="subtitle2"` trở thành dư thừa** sau §2.4.
   Không dọn ở đợt này: dọn chúng là một diff rộng, thuần hình thức, sẽ chôn vùi diff thật của
   Đ-7. Dọn ở đợt maintain.
4. `D-251` trong `docs/changelogs.html` **thiếu trường `tags`**, và `D-08` trùng id — cả hai
   **có từ trước** merge hôm nay (đã đối chiếu bản trước-giải-xung-đột), không phải do đợt này.
5. Đ-3/Đ-4 (màu nhóm môn), Đ-5 (trục shape/density/scale), Đ-6 (hoa văn), Đ-8 (bề rộng trường)
   của D-382 — vẫn nguyên.

---

## 7. Bẫy đo lường đã cắn trong chính phiên này

Ghi lại vì chúng sẽ cắn lại:

1. **Heredoc `<<'EOF'` trong môi trường này ăn mất một dấu `\`** ⇒ `new RegExp("<Tag\\b")` biến
   thành `"<Tag\b"` (ký tự **backspace** U+0008), regex không khớp gì và script trả **0** một
   cách im lặng. Bắt được chỉ vì con số 0 vô lý. **Đừng dùng escape regex trong heredoc** — so
   ký tự bằng code, hoặc kiểm script trên một mẫu đã biết đáp số trước khi tin nó.
2. **`/tmp` trong Git Bash không phải `/tmp` của Node** — Node giải `/tmp/x` thành `D:\tmp\x`.
   Dùng đường dẫn trong repo (thư mục `*.local` đã bị `.gitignore` chặn).
3. **Đếm `<Tên` chứ đừng đếm `Tên`** — và trừ cả file test: `grep "<FieldLabel"` = 52, số call
   site production là **49**.
4. **Script quét bằng cân dấu ngoặc sẽ báo dương tính giả** — `FormControlLabel control={…}` và
   thân của chính component wrapper. Phải lọc tường minh và **đếm lại sau khi lọc** (21 → 19).
