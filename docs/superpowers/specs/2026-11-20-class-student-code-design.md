# Mã học sinh theo lớp — thiết kế

> Ngày: 2026-11-20 · Trạng thái: owner đã duyệt, đã triển khai trên `feat/class-student-code` (D-461) · Bản mẫu UI: https://claude.ai/artifact/DkyRqDnzM3dJw4NH1JDnW1
> (riêng tư; bản tĩnh ở scratchpad phiên, không nằm trong repo).

## 1. Vì sao

Một giáo viên gửi tệp `MAU-TEP-XUAT-NGOINHANHO.xlsx`: 11 trang tính minh chứng luận văn, xuất từ
Sổ điểm. Mười trang dùng chung cột **Mã HS** (ví dụ `12B2-07`) để ghép dữ liệu giữa các trang và
đặt tên tệp (`12B2-07_B7_6.1_ban1.jpg`). Quy ước số 1 của tệp: "Cột Mã HS giống nhau ở mọi trang
tính và mọi bài".

Hệ thống chưa có mã này. `User.id` là cuid nội bộ, `User.email` là định danh duy nhất học sinh tự
nhập, `username` đã bỏ ở D-313. Mã của giáo viên khác id ở ba điểm: gắn với **lớp** chứ không với
tài khoản; **giáo viên đặt** (thường theo sổ lớp); ngắn và đọc được.

Đây là việc đầu tiên trong chuỗi "xuất theo mẫu luận văn". Mọi trang tính về sau dựa vào nó.
Theo mô hình sản phẩm: mã thuộc tầng Moodle (giống `idnumber` của học viên), không phải tầng
thương mại — **không gate theo tier**.

## 2. Mục tiêu · Không làm · Phản mục tiêu

**Mục tiêu**

1. Chủ khoá đặt mã cho từng học sinh của một lớp MANAGED, bằng ba cách: sửa tay từng em, tạo tự
   động theo mẫu, dán danh sách `email, mã`.
2. Cột Mã HS hiện ở bảng Học sinh (tab Học sinh của `/teach/classroom/[courseId]`).
3. Cột Mã HS có trong file Sổ điểm .xlsx đang xuất (cả 3 sheet). Đường CSV cũ (UI không còn nút
   nào gọi) giữ nguyên — _controller chốt_.
4. Khi xuất mà còn em chưa có mã: cảnh báo, không chặn. Cảnh báo chỉ hiện khi nút xuất đang dùng
   được (xuất cần `gradebook_export` — Ultra, theo tier chủ khoá); mã học sinh thì miễn phí cho mọi
   tier — _controller chốt_.

**Không làm trong đợt này**

- Học sinh xem mã của mình (owner đồng ý học sinh được biết mã, nhưng chỗ hiện để sau — ý tưởng
  gắn tag khoá/lớp/mã trong trang tài khoản học tập của học sinh).
- Cờ "tài khoản thử" (cột Loại tài khoản của mẫu) — việc riêng.
- 11 trang tính theo mẫu của giáo viên — đợt sau, dùng mã này.
- Gán mã cho lời mời đang chờ (`ClassInvite`) — owner chọn (b): chỉ gán cho em đã ở trong lớp.
- Mã cho lớp OPEN — lớp OPEN không có sổ điểm (§13.8).

**Phản mục tiêu** (làm ra mà dính một trong các điều này là hỏng, dù chạy được)

- Mã của một em **tự đổi** mà giáo viên không chủ động yêu cầu. Mã dùng để ghép file xuất giữa
  các lần; đổi ngầm làm hỏng dữ liệu luận văn đã xuất.
- Số của em đã rời lớp bị cấp lại cho em khác.
- Lưu dở một nửa lô (tạo tự động / dán) khi có xung đột.
- Co-teacher sửa được mã.

## 3. Quyết định đã chốt (owner, 2026-11-20)

| #   | Quyết định                                                                                               |
| --- | -------------------------------------------------------------------------------------------------------- |
| Q1  | Ba cách đặt mã: sửa tay, tạo tự động, dán danh sách. Làm cả ba trong đợt này.                            |
| Q2  | Tạo tự động theo **mẫu (pattern) do giáo viên nhập**, có tooltip giải thích rõ.                          |
| Q3  | Dán danh sách **chỉ gán cho em đã ở trong lớp**. Dòng không khớp được báo lại, không lưu gì cho dòng đó. |
| Q4  | Chỉ **chủ khoá** đặt/sửa mã. Co-teacher không có quyền. Admin toàn quyền.                                |
| Q5  | Học sinh được biết mã của mình — phần hiển thị để sau (xem §2).                                          |
| Q6  | Lưu mã ở **bảng riêng** (cách A, §4).                                                                    |

## 4. Các cách đã cân nhắc (lưu mã)

| Cách                                               | Đánh giá                                                                                                                                                                       |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A. Bảng riêng `ClassStudentCode`** — **ĐÃ CHỌN** | Một dòng cho mỗi cặp (lớp, học sinh). Em rời lớp vẫn giữ dòng ⇒ ràng buộc duy nhất của DB tự chặn việc cấp lại số. Em vào lại lớp giữ mã cũ. Không đụng bảng lịch sử tính ghế. |
| B. Cột trên `ClassMembership`                      | Bảng append-only (tính ghế) ⇒ sửa mã phá nguyên tắc đó. Vào lại lớp sinh dòng mới ⇒ mất mã. Unique phải lọc `leftAt` ⇒ số của em đã rời lại cấp được.                          |
| C. Cột trên `Enrollment`                           | Gắn với khoá, không với lớp. Lớp kết thúc ⇒ ghi danh chuyển sang lớp OPEN, mã đi theo sai lớp.                                                                                 |
| D. JSON trên `Class`                               | Không có unique ở DB ⇒ hai lần lưu đồng thời tạo mã trùng. Loại.                                                                                                               |

## 5. Mô hình dữ liệu

```prisma
/// Mã học sinh do chủ khoá đặt, theo LỚP (Moodle idnumber). Một dòng cho mỗi cặp
/// (lớp, học sinh). KHÔNG xoá dòng khi em rời lớp: dòng còn lại là thứ giữ số của em
/// đó không bị cấp lại (unique classId+codeNorm).
model ClassStudentCode {
  id          String   @id @default(cuid())
  classId     String
  class       Class    @relation(fields: [classId], references: [id], onDelete: Cascade)
  userId      String
  user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  code        String   // như giáo viên gõ, đã trim
  codeNorm    String   // khoá so sánh: trim + toUpperCase (xem §6.1)
  updatedById String?  // người đặt/sửa gần nhất (chủ khoá hoặc admin)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  @@unique([classId, userId])
  @@unique([classId, codeNorm])
  @@map("class_student_codes")
  @@schema("littlehouse")
}
```

- Có FK (khác `ClassMembership`, cố ý): mã của một lớp đã xoá là vô nghĩa. Lớp chỉ xoá được khi
  chưa có membership (`deleteClass`), nên cascade không bao giờ xoá mã của một lớp đã dùng.
- Xoá user ⇒ cascade xoá mã (cùng hành vi mọi bảng gắn user).
- **"Bỏ mã"** (giáo viên xoá trống ô) = **xoá dòng** ⇒ số đó trở lại dùng được. Đây là hành động
  chủ động của giáo viên, không phải "cấp lại ngầm".
- Migration viết tay theo `database` skill, áp dụng bằng `npm run db:migrate:deploy`.

## 6. Quy tắc nghiệp vụ

### 6.1 Một mã hợp lệ

- Sau khi trim: 1–20 ký tự; chỉ chữ (mọi chữ Unicode), số, và `- _ . /`. Không khoảng trắng bên trong.
- `codeNorm = code.normalize("NFC").trim().toUpperCase()` (không bỏ dấu tiếng Việt). Mã lưu cũng ở
  dạng NFC: bàn phím macOS gõ tiếng Việt ra NFD, nếu không chuẩn hoá thì `Bảo-01` gõ trên Mac bị báo
  sai ký tự và không trùng được với cùng mã gõ trên Windows (review vòng 1, D-461).
- Không trùng `codeNorm` trong cùng lớp, kể cả với mã của em đã rời lớp.

### 6.2 Ai là "em trong lớp"

Đúng tập `getClassMemberIds(classId)` (`src/lib/class-roster.ts`): lớp ACTIVE ⇒ membership đang
mở; lớp ENDED ⇒ mọi em từng tham gia. Chỉ những em này được gán/sửa/bỏ mã. Mã của người ngoài tập
này (đã rời lớp ACTIVE) là **mã đã giữ chỗ**: không hiện trên bảng, không sửa được, nhưng vẫn chặn
trùng.

Lớp MANAGED ở cả hai trạng thái ACTIVE và ENDED đều sửa được mã (giáo viên có thể cần sửa trước khi
xuất lần cuối). Lớp OPEN: mọi API trả 400, UI không hiện cột.

### 6.3 Tạo tự động

- **Mẫu**: chuỗi tối đa 20 ký tự, chứa **đúng một cụm `#` liền nhau**. Số dấu `#` = số chữ số (đệm
  0). Phần ngoài cụm `#` theo luật ký tự của §6.1.
  - `12B2-##` → `12B2-01…12B2-99` · `HS###` → `HS001…` · `A1.#` → `A1.1…A1.9`.
- **Bắt đầu từ số**: số nguyên ≥ 0, mặc định 1.
- **Thứ tự**: mặc định _theo tên như sổ lớp_ (so sánh từ cuối của họ tên, rồi cả họ tên, bằng
  `Intl.Collator("vi")`); lựa chọn thứ hai _theo ngày vào lớp_ = `joinedAt` **sớm nhất** trong mọi
  `ClassMembership` của em đó ở lớp này (em vào lại lớp vẫn xếp theo lần đầu), hoà thì theo tên.
  Tập em vẫn lấy từ `getClassMemberIds`; chỉ ngày dùng để xếp mới đọc thêm membership.
- **Áp dụng cho**:
  - _Chỉ em chưa có mã_ (mặc định): mã đã có giữ nguyên và được coi là đã dùng.
  - _Đánh số lại cả lớp_: mọi em trong lớp nhận mã mới; mã cũ của các em này **không** bị coi là
    đã dùng. Hiện cảnh báo "Mã của N em sẽ đổi. Các file Sổ điểm đã xuất trước đây sẽ không còn
    khớp mã."
- Duyệt số từ "bắt đầu", **bỏ qua số tạo ra mã đã dùng** (mã giữ chỗ luôn tính là đã dùng). Vượt
  `10^#-1` ⇒ lỗi "`##` chỉ đủ cho số đến 99. Thêm một dấu # vào mẫu."
- Xem trước cập nhật theo từng phím gõ: bảng _Học sinh · Mã hiện tại · Mã mới_, cùng dòng "Mã đầu
  tiên: … · bỏ qua 12B2-09 (em đã rời lớp)".

### 6.4 Dán danh sách

- Mỗi dòng `email<sep>mã`, `<sep>` là dấu phẩy, chấm phẩy hoặc tab (dán thẳng 2 cột Excel). Dòng
  trống bỏ qua. Email so sánh không phân biệt hoa thường. Tối đa 500 dòng.
- Mỗi dòng nhận đúng một kết quả:

| Kết quả                  | Điều kiện                                                                         | Lưu?      |
| ------------------------ | --------------------------------------------------------------------------------- | --------- |
| Gán mới                  | Em trong lớp, chưa có mã, mã hợp lệ, không xung đột                               | Có        |
| Đổi mã                   | Em trong lớp, đã có mã khác                                                       | Có        |
| Giữ nguyên               | Mã dán trùng mã hiện có của chính em đó                                           | Không cần |
| Chưa ở trong lớp         | Email không thuộc tập §6.2                                                        | Không     |
| Sai định dạng            | Không đúng 2 phần, hoặc phần 1 không phải email                                   | Không     |
| Mã không hợp lệ          | Vi phạm §6.1                                                                      | Không     |
| Em lặp lại               | Cùng email đã xuất hiện ở dòng trước                                              | Không     |
| Trùng mã trong danh sách | Cùng `codeNorm` đã xuất hiện ở dòng trước                                         | Không     |
| Mã thuộc em đã rời lớp   | Trùng mã giữ chỗ                                                                  | Không     |
| Mã đang thuộc em khác    | Trùng mã của em trong lớp mà em đó **không** được dán mã mới trong cùng danh sách | Không     |

- Hoán đổi trong cùng một lần dán (A nhận mã của B, B nhận mã khác) là hợp lệ.
- **Cách xét "Mã đang thuộc em khác" — _controller chốt_, một hàm thuần duy nhất cho cả client và
  server:**
  1. Xét từng dòng riêng lẻ theo các luật không phụ thuộc dòng khác (định dạng, §6.1, chưa ở trong
     lớp, em lặp lại, trùng trong danh sách, mã giữ chỗ). Dòng qua được bước này là _ứng viên_.
  2. Dựng trạng thái cuối = mã hiện tại của cả lớp, đè bằng mã của mọi ứng viên.
  3. Nếu một `codeNorm` xuất hiện ở hơn một em trong trạng thái cuối: mọi **ứng viên** góp vào chỗ
     trùng đó bị loại với kết quả "Mã đang thuộc em khác" (em không được dán giữ mã cũ).
  4. Lặp lại bước 2–3 đến khi không còn trùng. Mỗi vòng chỉ loại bớt ứng viên nên vòng lặp luôn
     dừng. Thứ tự dòng không ảnh hưởng kết quả.
- Nút áp dụng lưu các dòng _Gán mới_ + _Đổi mã_; nhãn ghi rõ "Gán 5 mã · bỏ qua 3 dòng".

### 6.5 Sửa tay

- Bấm ô mã trên bảng ⇒ ô nhập tại chỗ. Enter lưu, Esc huỷ, để trống = bỏ mã.
- Ô của em chưa có mã mở ra trống. Hệ thống không lưu mẫu đã dùng, nên không gợi ý mã kế tiếp
  (khác bản mẫu UI — bản mẫu gợi ý từ ô mẫu trong hộp thoại).
- Lỗi (trùng / không hợp lệ) là **lỗi tầng 1**: viền đỏ + helper text dưới ô, kiểm tra lại khi gõ.

### 6.6 Lưu theo lô — tất cả hoặc không

Mọi lần lưu (1 em hay cả lớp) đi qua cùng một hàm ghi, trong **một transaction**. Server kiểm tra
lại toàn bộ quy tắc §6.1–§6.4 trên dữ liệu mới nhất; bất kỳ vi phạm nào ⇒ không lưu gì, trả 409
kèm danh sách xung đột theo từng em. Hoán đổi mã trong một lô không được vấp unique index giữa
chừng (ví dụ: xoá các dòng bị đổi rồi tạo lại, hoặc cách tương đương — để builder chọn).

**Chống ghi đè ngầm (bổ sung khi review, D-461).** Mỗi dòng gửi kèm `expected` = mã client đang
thấy (`null` nếu em chưa có mã; bắt buộc, thiếu ⇒ 400). Server so `normalizeCode(mã hiện tại)` với
`normalizeCode(expected)`; khác ⇒ xung đột `stale` cho em đó, không lưu gì. So sánh bỏ qua hoa/thường
(`hs-01` → `HS-01` ở tab khác không bị coi là stale — cùng một mã theo unique index).

**Xung đột ghi đồng thời.** Transaction chạy `Serializable`. Prisma `P2034` ⇒ thử lại **một** lần.
`P2002`, hoặc lần thử lại vẫn `P2034`/`P2002` ⇒ đọc lại ngữ cảnh ngoài transaction, chạy lại
`checkBatch` để trả **lý do thật** (vd. `taken` khi tab khác vừa cấp cùng mã cho em khác); không thấy
xung đột nào ⇒ `stale` cho mọi dòng. Không bao giờ trả 500 cho xung đột ghi.

**Client khi gặp `stale`.** Xung đột `stale` mang `current` = mã em đang giữ trên server (`null` =
chưa có; vắng = không rõ, ở nhánh dự phòng). Ô sửa tại chỗ giữ nguyên chữ đã gõ, báo lỗi tầng 1
**nêu mã hiện tại** ("…vừa được đổi thành {code}. Lưu lần nữa sẽ thay mã đó.") và `router.refresh()`
để lần Enter sau gửi `expected` mới — giáo viên thấy mã của người kia trước khi quyết định ghi đè.
Hộp thoại tải lại ngữ cảnh và hiện banner.

## 7. Phân quyền (D-213: kiểm đủ 4 vai)

| Vai                 | Thấy cột Mã HS                                       | Đặt/sửa/bỏ mã       | Mã HS trong file xuất                    |
| ------------------- | ---------------------------------------------------- | ------------------- | ---------------------------------------- |
| Chủ khoá            | Có                                                   | Có                  | Có                                       |
| Co-teacher ACCEPTED | Có, chỉ đọc (không nút sửa, không nút "Mã học sinh") | **Không** — API 403 | Có (nếu đã xuất được theo gate hiện tại) |
| Admin               | Có                                                   | Có                  | Có                                       |
| Học sinh            | Không (để sau)                                       | Không               | —                                        |

- Ghi: `requirePermission(req, "update", "class", { courseId, requireOwner: true })` (admin tự
  bypass). Lấy `courseId` qua `resolveClassCourse(classId)` như các route lớp khác.
- Đọc danh sách mã cho hộp thoại: `requirePermission` với action `read` là **công khai**, nên route
  GET phải tự kiểm chủ khoá/admin (hoặc dùng cùng guard ghi). Co-teacher đọc mã qua dữ liệu bảng
  Học sinh (server page), không cần GET này.
- UI: server page tính `canEditCodes = isAdmin || isOwner` và truyền xuống; không tự suy ở client.

## 8. Giao diện

Bám bản mẫu. Mọi thành phần dùng component dùng chung (`component-reuse` skill): `ModernDialog`,
`ModernTabs`, `ModernTextField`, `ModernHelpTooltip`, `ModernAlert`, `ModernSnackbar`,
`ModernButton`, `ModernChip`. Chữ hành động luôn kèm icon. Mọi chữ qua i18n vi + en.

1. **Bảng Học sinh** (`RosterTable`): cột đầu "Mã HS" (font mono). Có mã ⇒ nút mã, hover hiện bút;
   chưa có ⇒ ô viền nét đứt "Thêm mã". **Giữ nguyên thứ tự hiện tại** (tiến độ thấp trước, chip
   "sortLowest") — _controller chốt_: bảng này là chỗ giáo viên tìm em chậm, bản mẫu ghi "Sắp theo
   mã" là sai. Chủ khoá/admin thấy dòng cảnh báo "N em chưa có mã học sinh" + nút "Tạo mã" ở đầu
   bảng; co-teacher không thấy.
   - Ô mã sửa được theo **luật riêng** `canEditCodes && lớp MANAGED` (ACTIVE hoặc ENDED). Không
     dùng `canAct` hiện có của `RosterTable` (chỉ ACTIVE).
2. **Nút "Mã học sinh"** (chỉ chủ khoá/admin, lớp MANAGED ACTIVE hoặc ENDED). Lớp ACTIVE: đặt cạnh
   "Thêm học sinh". Lớp ENDED: nút "Thêm học sinh" không hiện, nút "Mã học sinh" vẫn hiện ở cùng vị
   trí. Mở hộp thoại 2 tab:
   - _Tạo tự động_: Mẫu mã (+ tooltip, nội dung như bản mẫu), Bắt đầu từ số, Thứ tự đánh số, Áp
     dụng cho, Xem trước. Nút "Tạo N mã".
   - _Dán từ sổ lớp_: ô nhập nhiều dòng, ghi chú "chỉ gán cho em đã ở trong lớp", bảng kết quả theo
     từng dòng với chip trạng thái, tóm tắt đếm. Nút "Gán N mã · bỏ qua M dòng".
   - Xem trước tính ở client bằng **cùng hàm thuần** server dùng để kiểm tra (§9), từ dữ liệu của
     GET (em trong lớp + mã giữ chỗ). Lưu xong: đóng hộp thoại, toast "Đã tạo N mã học sinh".
   - 409 từ server (dữ liệu đổi giữa chừng): banner lỗi tầng 2 trong hộp thoại, tải lại dữ liệu,
     xem trước tính lại.
3. **Tab Sổ điểm**: nút xuất đang dùng được và còn em chưa có mã ⇒ `ModernAlert` warning cạnh nút
   xuất, nút "Tạo mã trước" (chỉ chủ khoá/admin) và nút xuất vẫn dùng được. Nút xuất bị khoá (chủ
   khoá chưa Ultra) ⇒ không hiện cảnh báo.

## 9. Mã nguồn dự kiến (builder có thể đổi tên)

- `src/lib/student-code.ts` — **thuần, không `server-only`**, dùng chung client/server: chuẩn hoá,
  kiểm một mã, parse mẫu, lập kế hoạch tạo tự động, parse + phân loại danh sách dán, kiểm một lô.
- `src/lib/student-code-service.ts` (`server-only`) — đọc dữ liệu hộp thoại, ghi một lô trong
  transaction.
- `src/app/api/classes/[id]/student-codes/route.ts` — `GET` (dữ liệu hộp thoại), `PUT` (ghi một lô
  `{ assignments: [{ userId, code: string | null }] }`). Zod schema ở `src/lib/validation.ts`.
- Bảng Học sinh: thêm `code` vào dữ liệu hàng; `RosterTable` + hộp thoại mới trong
  `src/app/teach/classroom/[courseId]/students/`.
- Xuất: `buildClassroomWorkbook` thêm cột Mã HS ngay sau cột STT ở cả 3 sheet. Tên cột qua i18n
  (`teach.gradebook.excel.*`). Mã qua `sanitizeExcelText` (CWE-1236) như họ tên và email.
  `gradebookToCsv` không đổi.

## 10. Kiểm thử

- `student-code.test.ts`: mọi nhánh §6.1, §6.3 (một/nhiều cụm `#`, không `#`, tràn chữ số, bỏ qua
  mã giữ chỗ, thứ tự tên tiếng Việt `Anh < Bảo < Châu < Đạt`, hai chế độ áp dụng), §6.4 (mỗi dòng
  của bảng kết quả, hoán đổi hợp lệ, CRLF, tab).
- Route: 4 vai (chủ khoá 200, co-teacher 403, admin 200, học sinh 403), lớp OPEN 400, userId ngoài
  lớp bị từ chối, lô có một xung đột ⇒ không dòng nào được lưu, hoán đổi trong lô thành công, mã
  giữ chỗ chặn trùng.
- UI: chủ khoá thấy nút + dòng cảnh báo, co-teacher thấy cột chỉ đọc và không thấy nút; sửa tay
  hiện lỗi dưới ô.
- Xuất: cột Mã HS có ở cả 3 sheet .xlsx, chuỗi bắt đầu bằng `=` được chặn công thức.
- Dán danh sách: thêm ca hoán đổi bị dây chuyền (A lấy mã của B, dòng của B bị loại ⇒ dòng A cũng bị
  loại), và ca đảo thứ tự dòng cho cùng kết quả.
- Bảng Học sinh: lớp ENDED vẫn sửa được mã; thứ tự hàng không đổi so với trước.
- Coverage code mới ≥ 70% (D-234).

## 11. Rủi ro đã thấy

- `getClassMemberIds` dedupe ở ứng dụng vì `ClassMembership` không có unique ⇒ tập "em trong lớp"
  phải lấy từ đúng hàm này, không tự query membership. Ngoại lệ duy nhất: đọc `joinedAt` sớm nhất
  để xếp thứ tự (§6.3).
- Collator phía server (Node ICU đầy đủ) và trình duyệt có thể xếp khác nhau ở ca hiếm ⇒ xem trước
  có thể lệch thứ tự với kết quả lưu. Giảm thiểu: client gửi **danh sách userId → mã đã tính**,
  server chỉ kiểm tra lô, không tự đánh số lại.
- Đánh số lại cả lớp làm lệch các file đã xuất — chỉ có cảnh báo, không có hoàn tác.

## 12. Để builder quyết

- Cách tránh vấp unique index khi hoán đổi trong một transaction.
- Vị trí đặt hộp thoại / tách component con, tên i18n key.
- Có `revalidate`/refresh nào sau khi lưu để bảng Học sinh cập nhật.
