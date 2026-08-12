# Trang chọn giao diện `/account/theme`

> Ngày: 2026-08-09 · Trạng thái: **đã chốt** (owner duyệt bản mẫu ngày 2026-08-09)
> Bản mẫu tham chiếu: Artifact `account-theme-page.html` (ngoài repo).

## 1. Vấn đề

Menu tài khoản (`HeaderAuth.tsx:256–321`) đang cõng **9 dòng** chỉ riêng phần giao diện:
một `ListSubheader` + 6 `MenuItem` bộ theme (kể cả "Mặc định hệ thống") + một
`ListSubheader` + 3 `MenuItem` độ đậm hoa văn. Cộng với 6 dòng điều hướng và dòng
đăng xuất, menu dài 20 dòng và phải cuộn.

Hai lỗi UX, không phải một:

1. **Dài và rối.** Việc chọn trang trí lấn át việc điều hướng — thứ người ta mở menu để làm.
2. **Chọn bằng chữ.** "Mực tím" là một dòng chữ. Không ai biết nó ra sao cho tới khi bấm
   thử rồi bấm về. Thao tác đổi-để-xem này chính là thứ trang mới xoá bỏ.

## 2. Giải pháp

Một trang `/account/theme` trong khu `/account` sẵn có, và menu thu về **một dòng dẫn tới nó**.

### 2.1 Menu tài khoản sau thay đổi

Một `MenuItem` "Giao diện": `PaletteIcon` + nhãn + 5 ô màu (mỗi ô là `primary.main` thật của
một bộ, ô của bộ **đang dùng** có vòng viền) + `ChevronIcon`. Bấm → `router.push("/account/theme")`.
9 dòng → 1 dòng; 20 dòng → 12 dòng.

Ô màu giữ lại vì nó trả lời "mình đang dùng bộ nào" mà không tốn dòng nào — mất hẳn ô màu
thì người dùng phải mở trang mới biết.

### 2.2 Trang `/account/theme`

Khung dùng lại nguyên khu `/account`: `AuthGuard` → `AccountNav` (thêm tab thứ 4) →
`PageContainer tier="wide"` + `PageHeader`.

Ruột chia hai cột (một cột khi hẹp):

**Cột trái — lựa chọn**

- Hàng chip lọc theo cấp học: Tất cả · Tiểu học · THCS · THPT & Đại học · Trung tính.
- Lưới thẻ: "Mặc định hệ thống" + 5 bộ. Mỗi thẻ gồm:
  - **ảnh trang thu nhỏ** dựng bằng đúng token của chính bộ đó — nền `neutral[50]`,
    hoa văn của bộ, thẻ giấy `neutral[0]`, nút `primary[600]`;
  - tên bộ + dấu tích khi đang chọn;
  - một câu mô tả;
  - nhãn cấp học + 4 ô màu (primary/accent/premium/nền).
- Khối hoa văn nền: 3 nấc (Nền phẳng / Nhạt / Rõ) vẽ bằng hoa văn **của bộ đang chọn**,
  ở đúng opacity `0 / 0.55 / 1`.

**Cột phải — xem thử (sticky)**

Thẻ khoá học, nút chính/phụ, hai ô đáp án (đúng / đã chọn), một `ModernAlert`. Cột này
**không** cần cơ chế xem thử riêng: bấm một thẻ là `setThemePreset` chạy, `ThemeRegistry`
dựng lại theme MUI cho **toàn app** (`ThemeRegistry/index.tsx:29-31`), nên khối này đổi da
cùng cả trang. Nó tồn tại để cho thấy skin trên **bề mặt người ta thật sự dùng**, chứ không
chỉ trên trang cài đặt.

## 3. Bốn quyết định đã chốt

| #   | Câu hỏi                          | Chốt                                                                                                                                                                            |
| --- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A   | Menu còn danh sách nhanh không?  | **Bỏ hẳn 9 dòng.** Còn 1 dòng dẫn sang trang + 5 ô màu chỉ báo.                                                                                                                 |
| B   | Nhãn cấp học: gợi ý hay bộ lọc?  | **Bộ lọc**, kèm nhãn trên từng thẻ.                                                                                                                                             |
| C   | Đổi là lưu luôn, hay có nút Lưu? | **Lưu luôn**, cập nhật lạc quan + lăn ngược khi lỗi — giữ nguyên cách `HeaderAuth.tsx:96` đang làm.                                                                             |
| D   | Ai xem được trang?               | **Mọi người, mọi thương hiệu.** D-356 đã gỡ cổng tier khỏi theme app; tab hiện cho cả nhãn trắng (khác `flags.billing` ở `AccountNav.tsx:26`, vì giao diện không phải billing). |

## 4. Kiến trúc

### 4.1 File mới — `src/app/account/theme/`

| File                     | Vai trò                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------- |
| `page.tsx`               | RSC. `generateMetadata` + `PageContainer` + `PageHeader` + `<ThemeGallery />`. Không logic.       |
| `theme-catalog.ts`       | Dữ liệu thuần: `ThemeId → ThemeLevel`, danh sách bộ lọc, hàm `matchesLevel`. Testable, không JSX. |
| `ThemeGallery.tsx`       | Client. Giữ state bộ lọc, đọc `useThemePreference`, cầm hai hàm lưu, ghép ba khối con.            |
| `ThemeSkinCard.tsx`      | Client. Một thẻ + ảnh thu nhỏ dựng từ ramp.                                                       |
| `ThemePatternPicker.tsx` | Client. Ba nấc hoa văn của bộ đang chọn.                                                          |
| `ThemePreviewPanel.tsx`  | Client, thuần trình bày. Đọc theme MUI hiện hành.                                                 |

Tách nhỏ vì hai lý do: ảnh thu nhỏ và ô hoa văn là hai thứ **dựng từ ramp bằng tay**
(không qua `theme.palette`) nên chúng dễ sai theo cách riêng và cần test riêng;
và `ThemeGallery` giữ phần _hành vi_ (lưu, lăn ngược, lọc) để test hành vi không phải
lội qua CSS.

### 4.2 File sửa

- `src/app/account/components/AccountNav.tsx` — thêm tab thứ 4, **không** bọc trong
  `flags.billing`.
- `src/components/Header/components/HeaderAuth.tsx` — xoá `chooseTheme` / `choosePattern`,
  xoá 9 `MenuItem`/`ListSubheader`, thêm một dòng dẫn. Xoá import chết
  (`Radio`, `ListSubheader`, `SparkleIcon`, `CheckIcon`, `PATTERN_INTENSITIES`, `useSnackbar`).
- `src/i18n/messages/{vi,en}.ts` — khoá mới dưới `themes.page.*`.

### 4.3 Không đụng tới

`PATCH /api/account/theme` đã nhận **từng khoá độc lập** (`route.ts:21-23`) — đúng cái trang
mới cần. Schema, DB, `ThemePreferenceContext`, `registry.ts`, `page-pattern.ts`: giữ nguyên.

## 5. Chuỗi dữ liệu

```
User bấm thẻ
  → setThemePreset(id)                    // lạc quan, context
  → ThemeRegistry dựng lại theme MUI      // cả app đổi da, kể cả cột xem thử
  → PATCH /api/account/theme {themePreset}
  → lỗi ⇒ setThemePreset(prev) + snackbar.error
```

Độ đậm hoa văn đi đường song song với `{patternIntensity}` — **gửi riêng**, không kèm
`themePreset`, vì route chỉ ghi khoá thực sự có mặt; gửi kèm sẽ biến một thao tác thành
hai lần ghi (bẫy đã ghi ở `HeaderAuth.tsx:113-115`).

## 6. Bẫy đã biết, phải né

1. **`theme.palette` KHÔNG dùng được cho ảnh thu nhỏ.** Theme MUI hiện hành là của bộ
   **đang chọn**; ảnh thu nhỏ phải là màu của **bộ mà thẻ đó đại diện**. Lấy từ
   `THEMES[id].skin.ramps` / `.semantic`, không từ `useTheme()`.
2. **Hoa văn phải suy bằng `buildPagePattern`**, không chép chuỗi. `page-pattern.test.ts`
   ép chuỗi phải đổi theo ramp; chép cứng là lệch âm thầm khi ai đó đổi màu.
3. **`prefers-contrast: more` tắt hoa văn toàn cục** (`theme.ts:286-288`). Ô hoa văn trên
   trang này là _mẫu_, không phải nền trang, nên **không** tắt theo — nhưng nếu tắt thì
   người dùng chọn "Rõ" mà nền trang vẫn phẳng. Đây là hành vi có sẵn, không phát sinh từ
   trang này; ghi lại để không ai coi là bug mới.
4. **"Mặc định hệ thống" ≠ một bộ.** Nó là `themePreset = null`; skin thật là của **thương
   hiệu host** (`useBrand().id`). Thẻ này phải vẽ bằng skin host, và dấu tích của nó chỉ
   bật khi `themePreset === null` — không phải khi `themePreset === "nha-nho"`.
   Hai trạng thái này khác nhau: đổi host brand thì cái đầu đi theo, cái sau thì không.
5. **Bốn vai đều giống nhau ở đây.** student / teacher-owner / co-teacher / admin dùng
   chung một đường: không cổng tier (D-356), không quyền theo hàng. Test phải **chốt sự
   giống nhau đó**, vì cái dễ hồi quy là ai đó thêm lại một `FeatureGate`.

## 7. Test

- `theme-catalog.test.ts` — `matchesLevel` cho từng cặp (bộ lọc × bộ), kể cả `null`.
- `ThemeSkinCard.test.tsx` — thẻ vẽ màu của **chính bộ nó**, không phải của theme hiện hành;
  `aria-pressed` đúng; phân biệt `null` với `"nha-nho"`.
- `ThemePatternPicker.test.tsx` — ba nấc, opacity đúng, hoa văn đổi theo bộ đang chọn.
- `ThemeGallery.test.tsx` — hành vi: lọc, PATCH gửi đúng khoá (chỉ `themePreset`, chỉ
  `patternIntensity`), lăn ngược khi lỗi, và **4 vai đều thấy đủ 6 thẻ**.
- `AccountNav.test.tsx` — tab thứ 4 hiện cả khi `flags.billing === false`.
- `HeaderAuth.test.tsx` — dòng "Giao diện" điều hướng `/account/theme`; menu **không còn**
  hàng radio nào; `Divider` trước đăng xuất còn nguyên (D-357).

Không test `page.tsx` (RSC async — repo chưa có tiền lệ).
