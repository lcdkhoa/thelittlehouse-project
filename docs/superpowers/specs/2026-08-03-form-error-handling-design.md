# Thiết kế: Báo lỗi form 3 tầng (field / form / hệ thống)

> Ngày: 2026-08-03 · Trạng thái: **đã chốt thiết kế, CHƯA implement**
> Quyết định của owner trong phiên 2026-08-03 (4 lựa chọn, xem §9).

## 1. Vấn đề — có chứng cứ, không suy đoán

Owner tạo mã giảm giá ở `/admin/discounts`, nhập **"Giá trị đơn tối thiểu = 0"**, nhận đúng
một dòng toast **"Lưu thất bại"**. Không biết ô nào sai, không biết sai gì.

Truy nguyên đầy đủ:

1. `minOrderAmount: z.number().int().min(1)` — `src/lib/validation.ts:1367` — **từ chối số 0**.
2. Client gửi `0` chứ không gửi `null`: `num = (s) => (s.trim() === "" ? null : Number(s))` —
   `src/app/admin/discounts/DiscountFormDialog.tsx:116`, dùng ở dòng `127`. `"0".trim() !== ""`
   nên `0` đi thẳng lên server.
3. Helper text ngay dưới ô ghi _"Để trống nếu không giới hạn"_ (`optionalVnd`) — người dùng nhập
   `0` là suy luận hợp lý. **Đây là bug thật, không chỉ là bug hiển thị.**
4. Server **đã trả về đủ thông tin field**: `handleApiError` → `jsonError(400, "Validation failed",
z.treeifyError(error))` — `src/lib/api-helpers.ts:75-77`.
5. Client **vứt sạch body**: `if (!res.ok) throw new Error("save failed")` —
   `DiscountFormDialog.tsx:142` → `catch { snackbar.error(...) }`.

Tức là: **thông tin lỗi đã có sẵn trên đường dây, client tự vứt đi.**

### Hiện trạng toàn repo (quét 2026-08-03)

| Mức                             | Số lượng           | Ví dụ                                                                                      |
| ------------------------------- | ------------------ | ------------------------------------------------------------------------------------------ |
| (a) Vứt sạch body → toast chung | 2 form             | `DiscountFormDialog.tsx:142`, `PlanFormDialog.tsx`                                         |
| (b) Đọc `json.error` → toast    | đa số              | `GrantSeatsDialog.tsx:61`, `RevocationQueue.tsx:48`, `MediaManager.tsx:192`                |
| (c) Map lỗi server vào field    | **1 chỗ duy nhất** | `ProfileSection.applyServerFieldErrors` — `src/components/Auth/ProfileSection.tsx:175-186` |

Tổng: **33 chỗ `if (!res.ok)` trong 22 file client**.

Lỗi client-side sẵn có (`QuizEditor` `errors[...]`, `LessonEditor` `examValidationErrors`) là
validate **trước khi submit**, state `Record<string,string>` viết tay từng form — không liên quan
tới lỗi server.

## 2. Mô hình 3 tầng — nguyên tắc trung tâm

Gốc rễ không phải "thiếu viền đỏ" mà là **mọi loại lỗi đều đổ vào một cái toast**. Tách 3 tầng,
mỗi tầng **một chỗ hiển thị cố định, không đổi**:

| Tầng             | Bản chất                                             | Ví dụ                                                                            | Hiển thị                                                              |
| ---------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **1 — Field**    | Lỗi thuộc về **đúng một ô**                          | `minOrderAmount ≥ 1`; `code` sai định dạng; **mã trùng (P2002)**                 | Viền đỏ + helper text **ngay dưới ô đó**                              |
| **2 — Form**     | Quy tắc **nhiều ô** hoặc nghiệp vụ không thuộc ô nào | `endsAt` phải sau `startsAt`; `DISCOUNT_IN_USE`; vượt trần ghế; `FEATURE_LOCKED` | Banner `ModernAlert severity="error"` **đầu form**, ở lại đến khi sửa |
| **3 — Hệ thống** | **Không phải lỗi người dùng**                        | 500, mất mạng, timeout, JSON hỏng                                                | `ModernSnackbar` (toast)                                              |

Toast "Lưu thất bại" đang dùng **tầng 3 để báo lỗi tầng 1** — sai tầng, nên mất sạch thông tin.

**Hệ quả quan trọng:** lỗi nghiệp vụ **không phải một tầng riêng**. Nó chỉ là "có field" hay
"không có field". Vì vậy wire format cần đúng một trường `field` để **định tuyến** — đó là điều
kiện cần để mô hình chạy được (§3).

## 3. Hợp đồng wire — một hình dạng duy nhất cho mọi lỗi

Sửa tại **một chỗ**: `handleApiError` (`src/lib/api-helpers.ts`).

```ts
{
  success: false,
  error: string,                      // key i18n ổn định, KHÔNG phải câu tiếng Anh
  field?: string,                     // có ⇒ tầng 1; không ⇒ tầng 2
  fields?: Record<string, string>,    // nhiều field cùng sai: path → key i18n
  code?: string,                      // giữ nguyên: FEATURE_LOCKED
  details?: unknown,                  // giữ tạm cho ProfileSection, xoá ở pha cuối
}
```

### 3.1 `DomainError` — thêm `field` (additive, không phá cái cũ)

`DomainError` **đã sẵn** mang `code` ổn định mà client map sang tiếng Việt
(`src/lib/domain-error.ts:12-19`; 62 chỗ `throw new DomainError(...)`). Cơ chế "server trả key"
đã tồn tại — chỉ thiếu `field`:

```ts
constructor(code: string, status = 400, field?: string)
```

Tham số thứ 3 optional ⇒ **62 chỗ throw hiện tại không phải sửa**. Chỉ bổ sung `field` cho những
code thực sự thuộc về một ô (ví dụ `DISCOUNT_CODE_TAKEN` → `"code"`).

### 3.2 ZodError → `fields`

Thay vì bắt client tự lội `details.properties`, `handleApiError` phẳng hoá tại nguồn:

- `issue.path` join bằng `.` → khoá field. Mảng/lồng nhau: `["options", 0, "text"]` →
  `"options.0.text"`. Client dùng đúng chuỗi đó với `fieldProps("options.0.text")`.
- `issue.message` **là key i18n** (§4), không phải câu tiếng Anh.
- Một field sai nhiều rule ⇒ lấy issue **đầu tiên** (đừng chồng nhiều dòng đỏ dưới một ô).

### 3.3 Prisma `P2002` → tầng 1

`error.meta.target` cho biết cột đụng unique. Map cột → tên field của form
(`api-helpers.ts:83-86` hiện chỉ nhét vào câu chữ tiếng Anh). Mã giảm giá trùng phải **tô đỏ ô
"Mã giảm giá"**, không phải toast.

### 3.4 Còn lại

`AuthError` (401/403), `RateLimitError` (429), 500 → **tầng 3 hoặc tầng 2**, không bao giờ tầng 1.

## 4. i18n — server trả key, client resolve

Message zod hiện là tiếng Anh cứng ("Too small: expected number to be >=1") — **không được show
thẳng cho người dùng**. `ProfileSection` né bằng cách tự dịch lại từ rule client
(`ProfileSection.tsx:169-186`), cách này nhân đôi rule và sẽ lệch khi schema đổi.

**Quy ước:** message trong `validation.ts` là **key**, không phải câu.

```ts
minOrderAmount: z.number().int().min(1, "errors.field.minOrderMin").nullable().optional(),
```

Namespace: `errors.field.*` trong `src/i18n/messages/{vi,en}.ts` — **bắt buộc cả hai ngôn ngữ**
(quy tắc i18n sẵn có của repo).

**Bẫy đã xác minh:** `translate()` trả về **chính cái key** khi thiếu message, kèm `console.warn`
(`src/i18n/index.ts:42-44`). Gọi `t(key)` thẳng ⇒ người dùng thấy chuỗi thô `errors.field.minOrderMin`.
Vì vậy **phải** qua helper có fallback:

```ts
// key không resolve được ⇒ lùi về errors.validation, không phơi key ra UI
resolveFieldError(t, key) => t(key) === key ? t("errors.validation") : t(key)
```

### Cách viết message

Nói **cách sửa**, không chỉ nói sai:

- ✗ "Dữ liệu không hợp lệ."
- ✓ "Giá trị đơn tối thiểu phải từ 1 trở lên, hoặc để trống nếu không giới hạn."

## 5. Hợp đồng client — một đường đi duy nhất

Tính nhất quán **không đến từ rule dài**, mà từ chỗ **cách đúng là cách dễ nhất**.

### 5.1 `useFormErrors()` — hook dùng chung

Mọi form gọi cùng một hook; không ai còn viết tay `if (!res.ok) throw`.

```ts
const { fieldProps, formError, submit, clearField } = useFormErrors();
// ...
<ModernTextField {...fieldProps("minOrderAmount")} label={...} />
{formError && <ModernAlert severity="error">{formError}</ModernAlert>}
```

`fieldProps(name)` trả về `{ id, error, helperText }` — xem §6 vì sao **bắt buộc có `id`**.
Hook phải giữ được `helperText` gốc của ô (hint) khi không có lỗi, và **thay** bằng message lỗi
khi có.

### 5.2 `apiFetch` — chokepoint sẵn có

`src/lib/api-fetch.ts` đã là điểm chặn cho `FEATURE_LOCKED`. Mở rộng để parse hợp đồng §3 một
lần, thay vì 22 file mỗi file parse một kiểu.

## 6. Hợp đồng render — mọi component nhập liệu

**Bắt buộc** nhận `error` + `helperText` + `id`.

| Component                                           | Tình trạng                                                   |
| --------------------------------------------------- | ------------------------------------------------------------ |
| `ModernTextField`                                   | ✅ pass-through MUI `TextField` (index.tsx:127)              |
| `ModernDateTimePicker`                              | ✅ có `error`/`helperText` riêng (index.tsx:63-64, 774, 827) |
| `ModernToggle`, nhóm `ModernChip`, `ModernDropzone` | ❌ **không có chỗ đặt lỗi**                                  |

Nhóm chip "Áp dụng cho gói" / "Áp dụng cho chu kỳ" hiện là `Typography caption` + `Stack` viết
tay (`DiscountFormDialog.tsx:252-285`) — `planKeys`/`intervals` vẫn có thể fail server mà **không
có chỗ nào hiển thị**.

### `ModernField` — wrapper mới (owner đã duyệt)

Một component bọc chung: `label` + `children` + `helperText`/`error` + dấu `*` bắt buộc. Dùng cho
mọi field phi-input. **Không** sửa `ModernToggle`/`ModernChip`/`ModernDropzone` — chúng vẫn là
control thuần, `ModernField` lo phần khung + lỗi. Việc này cũng xoá được đoạn
`Typography caption + Stack` lặp lại ở nhiều form.

### Bẫy a11y đã xác minh trong `node_modules`

MUI chỉ nối `aria-describedby` tới helper text **khi có `id`**:

```js
// node_modules/@mui/material/TextField/TextField.js:137
const helperTextId = helperText && id ? `${id}-helper-text` : undefined;
```

Form hiện **không truyền `id`** ⇒ trình đọc màn hình biết ô "invalid" (`aria-invalid` MUI tự set,
`InputBase.js:522`) nhưng **không đọc được lỗi là gì**. Vì vậy `fieldProps()` **luôn** trả `id`.

## 7. Quy tắc hành vi

1. **KHÔNG disable nút Lưu.** `canSave` (`DiscountFormDialog.tsx:154-159`) làm nút xám mà không
   nói vì sao — người dùng ngồi đoán. Nút luôn bấm được; bấm xong hiện lỗi tại field.
2. **"Reward early, punish late".** Lần đầu chỉ validate **khi submit**. Sau khi một ô đã đỏ thì
   validate lại **khi gõ** để nó xanh ngay — không bắt submit lại mới biết đã đúng.
3. **Focus + `scrollIntoView` tới ô sai đầu tiên.** Dialog cuộn được ⇒ ô đỏ rất dễ nằm ngoài màn
   hình. Repo **chưa có tiền lệ nào** (grep `scrollIntoView` = 0 kết quả) — phải làm mới.
4. **Không chỉ dùng màu** (WCAG 1.4.1): viền đỏ **kèm chữ**, không bao giờ chỉ viền đỏ.
5. **Xoá lỗi đúng phạm vi**: lưu thành công ⇒ xoá hết; sửa một ô ⇒ chỉ xoá lỗi ô đó, giữ lỗi ô khác.
6. **Lỗi tầng 1 KHÔNG kèm toast.** Đỏ ở field là đủ; thêm toast là nhiễu (`ProfileSection.tsx:234-235`
   đã làm đúng — có comment "no toast needed").

### 7.2 Ca suy biến: surface không có form (D-323)

Một surface **chỉ gồm nút hành động**, không có ô nhập và không có chỗ đặt banner mà không phá bố
cục, thì **tầng 2 cũng đi toast**. Ca đầu tiên là `LessonActions`: cặp nút _Ghi danh_ / _Đánh dấu
hoàn thành_ nằm trong footer ghim (D-244), nhét `ModernAlert` vào đó là đẩy nội dung bài học.

Đây **không phải** giấy phép bỏ banner cho tiện. Điều kiện: (a) không có ô nhập nào ⇒ không có
tầng 1 để nhắm; (b) không có vùng form để banner sống mà không làm hỏng bố cục. Panel, dialog, hay
bất cứ thứ gì có tiêu đề riêng thì **vẫn phải** có banner — `ResetProgressDialog` và
`PendingInvitesList` (D-322) cũng thuần hành động nhưng đều có chỗ, nên đều dùng banner.

> **Bất biến vẫn nguyên giá trị:** ca suy biến này đổi _chỗ hiện_, không bao giờ đổi _có hiện hay
> không_. `LessonActions` trước D-323 không hiện gì cả — đó mới là thứ bị cấm.

## 8. Kế hoạch retrofit — 22 file / 33 chỗ

Owner chọn **retrofit toàn bộ**. Chia đợt để mỗi đợt tự đứng được và test được:

- **Pha 0 — Hạ tầng.** `DomainError.field`; `handleApiError` xuất `field`/`fields`; `apiFetch`
  parse; `useFormErrors`; `ModernField`; `resolveFieldError` + namespace `errors.field.*` (vi+en).
  Chưa đụng form nào.
- **Pha 1 — Hai form tệ nhất + bug thật.** `DiscountFormDialog`, `PlanFormDialog` (2 chỗ vứt sạch
  body). Kèm **fix `minOrderAmount` không nhận 0** — quyết định cần owner chốt: nới schema cho
  phép `0`, hay client quy `0 → null`. Pha này là **mẫu tham chiếu** cho các pha sau.
- **Pha 2 — Form admin còn lại.** _Đã giao (D-320) 8 surface:_ `GrantSeatsDialog`, `BroadcastForm`,
  `RevocationQueue`, `UserActionsPanel`, `CourseProgressPanel`, `orders`, **`DiscountsManager`**,
  **`PlansManager`** (hai Manager thêm vào vì Pha 1 chỉ làm hai _FormDialog_, phần bảng chưa thuộc
  pha nào). `audits` **bị bỏ khỏi Pha 2** và **đóng ở D-321** theo cách khác — xem dưới.
- **Pha 2b — đóng nợ Pha 2 (D-321).** `UserActionsPanel` thực ra **có** hai ô nhập
  (`name`/`email` → `adminUpdateUserSchema`) nên được retrofit đủ tầng 1 bằng **một
  `useFormErrors` riêng** (`idPrefix="profile"`): hook hành động gọi `reset()` mỗi lần bấm nút, dùng
  chung sẽ xoá trắng ô đỏ. Thêm `fallbacks` ngữ cảnh cho hook (§9b bước 4), đưa banner tầng 2 lên
  **đầu form** + tự `scrollIntoView`, và chốt **GET danh sách thuần = tầng 3 = toast** — áp cho
  `audits/page.tsx` cho khớp `orders`. (`payment/result/page.tsx` **không** thuộc diện này: nó không
  có `setError`, trang tự render trạng thái `isFailed`/`isUnknown`.)
- **Pha 3 — Teach.** _Đã giao (D-322):_ `CertificateSettings`, `CourseBackupSettings`,
  `ProctorSettings`, `MediaManager`, `RosterTable`, `ResetProgressDialog`, `PendingInvitesList`.
  Ba cái đầu + `MediaManager` có ô nhập thật ⇒ tầng 1; bốn cái còn lại là hành động ⇒ banner + toast.
  **Lưu ý:** bảy file này **không** dùng stopgap `serverErrorText` — chúng ở mức tệ hơn
  (`if (!res.ok) throw new Error()`, vứt sạch body = class (a) ở §1), nên đừng đo tiến độ epic bằng
  `grep serverErrorText`.
- **Pha 4 — Learner.** _Đã giao (D-323):_ `CourseNotes`, `MyNotesList`, `ClassInvitesPanel`,
  `ClassInviteBanner`, `AssignmentSubmit`, `LessonActions`, `NotificationPreferencesSection`.
  Chỉ `AssignmentSubmit` có đích **tầng 1** (`ModernField` cho vùng làm bài + dropzone); hai màn
  ghi chú cố ý **không** có (ô nhập nằm trong `NoteCard`, thẻ đã đóng chế độ sửa trước khi lỗi về
  ⇒ bất biến §9b tự đẩy lên banner). **`LessonActions` chỉ toast** — xem §7.2.
  Kèm namespace i18n mới **`errors.domain.<CODE>`** cho mã `DomainError` (đóng một phần nợ ghi ở
  §10): `serverErrorText` tra namespace này thay vì tra key top-level.
- **Pha 5 — Dọn.** _Đã giao (D-324):_ `ProfileSection` chuyển sang `useFormErrors` (bỏ
  `applyServerFieldErrors` viết tay); xoá `details: z.treeifyError` khỏi nhánh ZodError khi hết chỗ
  đọc (**tham số thứ 3 của `jsonError` vẫn dùng thật** — `NOTE_LIMIT`, `TRANSFER_*`, `IN_USE` — nên
  `ApiErrorBody.details` giữ nguyên); `ChangePasswordSection` bỏ heuristic `.includes("current")`.
  Kèm hai chỗ hạ tầng mà việc dọn phơi ra:
  1. `resolveFieldError` tra `errors.domain.<CODE>` cho chuỗi khớp `DOMAIN_CODE_SHAPE`, giống
     `serverErrorText`. Trước đó **mọi** `DomainError` có `field` đều tô ô đỏ bằng "Dữ liệu không
     hợp lệ" — vứt đúng cái mã mà server gửi.
  2. `handleApiError` nhánh 500 trả **key** `errors.generic` thay cho câu tiếng Anh
     `"Internal server error"` (§9b phân loại theo **hình dạng**, nên câu đó bị coi là prose và
     truyền thẳng lên màn hình người dùng Việt, đồng thời **đè** cả fallback ngữ cảnh của surface).

> **Đo lại phạm vi còn lại (2026-08-03).** Có **HAI** nhóm nợ khác nhau, đừng nhầm:
>
> 1. **Vứt sạch body** (class (a) ở §1) — `if (!res.ok) throw new Error()` rồi một toast chung.
>    Đây là nhóm **tệ hơn** và là nhóm Pha 3 vừa đóng (7 file `/teach`).
> 2. **Dùng stopgap** `serverErrorText`/`serverErrorMessage` — sau Pha 5 còn **19 surface**
>    (`QuizEditor`, `CourseEditor`, `BankManager`, `DiscussionThread`, `QuizRunner`, `BlockEditor`,
>    `LessonEditor`, `SubmissionsManager`…). Nhóm này **đã** hiển thị đúng prose/key, chỉ chưa có
>    tầng 1 — **không thuộc phạm vi 22 file/33 chỗ mà owner đã chốt**, nên epic đóng ở đây; muốn
>    retrofit tiếp thì đó là một đợt mới, cần owner duyệt phạm vi.
>
> Hai nhóm **không giao nhau**. Vì vậy `grep serverErrorText` **không** đo được tiến độ epic —
> quét cả `if (!res.ok)` trước khi bắt đầu mỗi pha.

## 9. Quyết định của owner (2026-08-03)

1. **Nguồn message** — server trả **i18n key**, client resolve. (Không dùng cách client tự dịch
   theo field như `ProfileSection`.)
2. **Field phi-input** — thêm **`ModernField` wrapper mới**, không nhồi prop vào từng component.
3. **Wire format** — làm **đủ 3 tầng**: `DomainError` mang `field`, P2002 map sang field.
4. **Phạm vi** — **retrofit toàn bộ** 22 file / 33 chỗ.

## 9b. Bất biến đã siết sau review Pha 1 (D-318 / D-319)

> **KHÔNG BAO GIỜ có lỗi API mà UI không hiển thị gì.**

Vòng review đầu phát hiện hai cách lỗi vẫn "tàng hình" dù đã có mô hình 3 tầng:

1. **Tier-1 với `field` không khớp ô nào** (ví dụ zod trả path mảng `planKeys.0` trong khi form chỉ
   đăng ký `planKeys`) ⇒ không ô nào tô đỏ, banner lại bị xoá ⇒ màn hình đứng im.
2. **Ô có render nhưng không định vị được** vì control không nhận `id` ⇒ tô đỏ được nhưng **không
   focus/scroll và không có `aria-describedby`**.

**Cách thi hành (`useFormErrors.applyParsed`):** đối chiếu tên lỗi với **DOM thật**
(`document.getElementById`), không phải một registry ghi trong lúc render. `located.length !==
names.length` ⇒ **bật banner tier 2** bên cạnh phần đã tô đỏ.

Vì sao **không** dùng registry ghi khi render: ghi `ref` trong giai đoạn render vi phạm quy tắc
render thuần của React (render bị huỷ/khởi động lại sẽ để lại state lệch pha), và sẽ **tự rỗng** nếu
một form nào đó bọc vùng field trong `React.memo`. Tra DOM luôn phản ánh commit gần nhất, và đó
đúng là thứ người dùng đang nhìn.

**Hệ quả bắt buộc:** control nào tham gia mô hình lỗi thì **phải nhận `id`**.
`ModernDateTimePicker` được bổ sung `id` (+ `aria-invalid`, `aria-describedby`) vì
`errors.field.endsAtAfterStarts` nhắm thẳng vào nó và **không có client check chặn trước**.

### `handleApiError` trả về HAI loại chuỗi — đừng xử như một

Đây là chỗ dễ sai nhất, và đã sai hai lần trong epic này:

| Loại                                                                                   | Nguồn                                                                                                  | Được lên màn hình?                                                                                          |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| **Token máy** — key i18n (`errors.validation`), code `DomainError` (`DISCOUNT_IN_USE`) | ZodError, P2002, `DomainError`                                                                         | **KHÔNG** — phải dịch, hoặc lùi fallback                                                                    |
| **Prose cho người dùng**                                                               | `AuthError`, `RateLimitError`, `FeatureError`, Better Auth `APIError` đều truyền thẳng `error.message` | **CÓ** — thay bằng fallback là **mất thông tin** ("Too many attempts, try again in 60s" → "Không lưu được") |

**Stopgap cho surface chưa retrofit** — `serverErrorText(t, raw, fallback)` và
`serverErrorMessage(t, err, fallback)` trong `src/lib/resolve-field-error.ts`:

1. nhận dạng theo **hình dạng** trước (`^[a-z]\w*(\.\w+)+$` = key, `^[A-Z][A-Z0-9_]*$` = code);
2. không khớp hình dạng ⇒ **prose, giữ nguyên**;
3. khớp và `t()` dịch được ⇒ dùng bản dịch;
4. khớp nhưng không dịch được ⇒ **fallback theo ngữ cảnh của caller** ("Không lưu được bài học"),
   chứ không phải "Dữ liệu không hợp lệ" chung chung.

Kiểm hình dạng **trước** khi gọi `t()` cũng tránh `translate()` spam cảnh báo missing-message cho
mọi câu prose. Đây là hàng rào cho tới khi từng form được retrofit ở Pha 2–5 — **không phải** đích đến.

## 10. Rủi ro & điểm phải soi khi implement

- **`fields` với path lồng nhau.** `QuizEditor` có field kiểu `options.0.text`. Hook phải chịu
  được path có số, và form phải map được path đó về đúng ô đang render trong vòng lặp.
- **Đổi message zod thành key = đổi test.** Test nào đang assert câu tiếng Anh của zod sẽ đỏ.
  Đây là **đỏ mong đợi**, không được "sửa cho xanh" bằng cách hạ assertion.
- **Trùng key ↔ lệch ngôn ngữ.** Thêm `errors.field.*` mà quên `en.ts` ⇒ người dùng EN thấy chuỗi
  thô (vì `translate` trả key, §4). Cần test chốt hai file message có cùng tập khoá.
- **`P2002` không phải lúc nào cũng thuộc về form.** `meta.target` có thể là cột người dùng không
  nhìn thấy ⇒ phải có nhánh fallback về tầng 2, đừng tô đỏ bừa một ô.
- **Đủ 4 vai (D-213).** Mỗi form retrofit phải test student / teacher-owner / co-teacher ACCEPTED
  / admin ở những chỗ hành vi rẽ theo vai — đặc biệt `FEATURE_LOCKED` (tầng 2) vs lỗi validate
  (tầng 1), và gate resolve trên tier của **owner** chứ không phải actor.
- **Bug fix phải có test đỏ trước** (quy tắc repo): bug `minOrderAmount = 0` cần một test tái hiện
  viết TRƯỚC khi sửa.
- **Không disable nút Lưu** sẽ làm một số test hiện có đỏ (test đang assert nút disabled). Đó là
  thay đổi hành vi **có chủ đích**, phải cập nhật test chứ không giữ hành vi cũ.
