# Chuyển quyền sở hữu khóa học (Owner transfer) — thiết kế

**Ngày:** 2026-07-26 · **Decision Log:** D-263 (dự kiến) · **Trạng thái:** đã duyệt thiết kế, chờ kế hoạch triển khai

---

## 1. Vấn đề

`Course.ownerId` hiện là **bất biến sau khi tạo**: trong toàn bộ codebase chỉ có một điểm ghi duy nhất
(`src/app/api/courses/route.ts:62`, lúc create). Không có đường nào để một giáo viên trao lại khóa học
cho giáo viên khác — kể cả khi họ nghỉ dạy, đổi vai trò, hay bàn giao lớp.

Spec Phase 13 đã liệt kê "transfer ownership" là quyền **owner-only**
(`docs/superpowers/specs/2026-07-04-phase-13-class-communication.md:49`) nhưng chưa từng triển khai và
chưa có quyết định nào trong Decision Log.

Cái khó không nằm ở việc ghi `ownerId`. Nó nằm ở chỗ **owner là trục mà toàn bộ entitlement của khóa
học quay quanh**: mọi gate course-scoped resolve theo `course.owner.tier` tại thời điểm request
(D-152 → D-203 → D-219). Đổi owner = flip toàn bộ khả năng của khóa ngay lập tức. Nếu làm nguyên bản
"UPDATE ownerId", ta tạo ra ít nhất ba lớp lỗi: vi phạm hạn mức im lặng, dữ liệu tồn đọng trỏ về người
cũ, và một lỗ hổng cho phép owner cũ phá nội dung của khóa đã chuyển.

---

## 2. Phạm vi

**Trong phạm vi**

- Luồng hai bước: owner gửi lời mời → giáo viên nhận chấp nhận hoặc từ chối.
- Preflight kiểm tra hạn mức của người nhận, chặn cứng khi trạng thái sau chuyển giao không hợp lệ.
- Cảnh báo tường minh cho những khả năng bị mất mà vẫn hợp lệ, buộc người nhận xác nhận.
- Dọn dẹp dữ liệu tồn đọng trong một transaction.
- Owner cũ tự chọn ở lại làm trợ giảng hay rời hẳn.
- Thông báo cho người nhận, owner cũ, và học viên đã ghi danh.
- Audit bất khả xâm phạm + rate limit + cooldown.

**Ngoài phạm vi (cố ý — YAGNI)**

- Route admin riêng để cưỡng chế chuyển. Không cần: `requirePermission(..., { requireOwner: true })`
  đã admin-bypass, nên admin dùng chung route owner được, chỉ khác `fromUserId` lấy từ
  `course.ownerId` chứ không phải id của admin.
- Chuyển `BankQuestion` (tài sản cá nhân của giáo viên; câu hỏi trong quiz đã là snapshot nên khóa
  vẫn chạy bình thường).
- Chuyển `CourseSeries` (kệ trưng bày cá nhân).
- Chuyển hàng loạt nhiều khóa.
- Trang lịch sử "các owner trước đây" hiển thị công khai. Audit log là đủ.
- Hoàn tác một lần chuyển đã hoàn tất. Muốn lấy lại thì owner mới chuyển ngược (xem cooldown §6).
- Gắn `courseId` cho ảnh upload để ảnh đi theo khóa — cần spec riêng, lý do ở §7.1.
- Thêm mã lỗi phân loại nguyên nhân 403 vào `AuthError` — lý do ở §9.1.

---

## 3. Nguyên tắc thiết kế

Ba nguyên tắc, lấy từ GitHub repository transfer, Google Drive ownership transfer, Salesforce record
transfer, và quy trình chuyển nhượng tên miền ICANN. Mọi quyết định phía dưới truy được về một trong ba:

1. **Không để một cam kết đang chạy chết im lặng.** Nếu chuyển giao làm mất một khả năng, hệ thống
   phải hoặc chặn, hoặc chủ động tắt và nói rõ — không để cờ `enabled: true` nằm đó mà thực tế không
   chạy.
2. **Đổi chủ phải vô hình với người tiêu thụ.** Học viên không nên cảm nhận được gì ngoài tên giáo viên.
3. **Có danh sách công khai "cái gì đi theo, cái gì ở lại".** Đây là thứ giảm tranh chấp nhiều nhất.

Nguyên tắc phân loại dữ liệu: **thứ thuộc về _khóa học_ thì đi theo; thứ thuộc về _con người_ thì ở
lại; thứ là _lịch sử_ thì bất khả xâm phạm.**

---

## 4. Mô hình dữ liệu

### 4.1 Enum + model mới

```prisma
enum OwnerTransferStatus {
  PENDING
  ACCEPTED
  DECLINED
  CANCELLED
  EXPIRED

  @@schema("littlehouse")
}

// A pending/settled handover of Course.ownerId from one teacher to another
// (D-263). Two-step by design: the recipient must accept, so nobody can be
// forced to hold a course (and its quota/storage) against their will.
model CourseOwnerTransfer {
  id       String @id @default(cuid())
  courseId String
  course   Course @relation(fields: [courseId], references: [id], onDelete: Cascade)
  // The owner AT INVITE TIME. Accepting re-checks that Course.ownerId still
  // equals this — otherwise a second, concurrent transfer already landed.
  fromUserId String
  from       User   @relation("OwnerTransferFrom", fields: [fromUserId], references: [id], onDelete: Cascade)
  toUserId   String
  to         User   @relation("OwnerTransferTo", fields: [toUserId], references: [id], onDelete: Cascade)
  status     OwnerTransferStatus @default(PENDING)
  // The old owner's choice, made when sending: stay on as an ACCEPTED
  // co-teacher, or lose all access. Also decides whether the guest share
  // token is cleared on accept.
  keepAsCoTeacher Boolean   @default(true)
  message         String?
  expiresAt       DateTime
  respondedAt     DateTime?
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt

  @@index([courseId, status])
  @@index([toUserId, status])
  @@map("course_owner_transfers")
  @@schema("littlehouse")
}
```

Thêm quan hệ ngược: `Course.ownerTransfers`, `User.ownerTransfersSent` (relation
`"OwnerTransferFrom"`), `User.ownerTransfersReceived` (relation `"OwnerTransferTo"`).

### 4.2 Ràng buộc "mỗi khóa tối đa một lời mời PENDING"

Prisma không biểu diễn được partial unique index, nên phải viết tay trong migration SQL:

```sql
CREATE UNIQUE INDEX course_owner_transfers_one_pending
  ON littlehouse.course_owner_transfers (course_id)
  WHERE status = 'PENDING';
```

Cách áp: `npx prisma migrate dev --create-only` để sinh SQL tạo bảng, thêm câu lệnh trên vào cùng file
migration, rồi `npm run db:migrate:deploy`. Không có bảng nào bị drop nên không cần hand-author toàn bộ.

Ràng buộc này giải quyết luôn race "hai lời mời song song, cả hai accept" ở tầng database, không cần
khoá bi quan.

---

## 5. Lõi thuần: đánh giá trước khi chuyển

`src/lib/owner-transfer-core.ts` — thuần, không import prisma, không side effect. Nhận một object
"facts" đã thu thập sẵn và trả về ba danh sách.

```ts
export type TransferBlockerCode = "PRIVATE_QUOTA" | "STORAGE_QUOTA" | "CERT_ENABLED_WITH_STUDENTS";

export type TransferWarningCode =
  | "CERT_DISABLED"
  | "STUDENT_CAP_BELOW_CURRENT"
  | "COTEACHER_OVER_LIMIT"
  | "QUIZ_ADVANCED_READONLY"
  | "MODULE_LOCK_READONLY"
  | "APPEARANCE_CHANGE"
  | "IMAGES_STAY_WITH_OLD_OWNER";

export type TransferEffectCode =
  | "MEDIA_MOVED"
  | "SERIES_DETACHED"
  | "SETTINGS_COPIED"
  | "CERT_ISSUER_CLEARED"
  | "COTEACHER_ROW_REMOVED"
  | "OLD_OWNER_STAYS"
  | "SHARE_DISABLED"
  | "STUDENTS_NOTIFIED";

export function evaluateTransfer(facts: TransferFacts): {
  blockers: { code: TransferBlockerCode; limit: number; current: number }[];
  warnings: { code: TransferWarningCode; limit?: number; current?: number }[];
  effects: TransferEffectCode[];
};
```

`TransferFacts` gồm: visibility của khóa, số học viên đang ghi danh, số trợ giảng (PENDING + ACCEPTED),
tổng `sizeBytes` của `MediaAsset` thuộc khóa, có `CourseCertConfig.enabled` hay không, có module đang
khóa hay không, có câu hỏi thuộc loại nâng cao hay không (media / CHART / CLASSIFICATION **hoặc ORDERING** / GROUP /
random pool), `keepAsCoTeacher`, người nhận có đang là trợ giảng hay không, khóa có `shareToken` hay
không; cộng với hạn mức đã resolve của người nhận (`max_private_courses`, `storage_max_mb`,
`max_students_per_course`, `co_teachers_per_course`) và các cờ boolean (`course_certificate`,
`quiz_media`, `interactive_chart`, `interactive_classification` [áp cả ORDERING — cùng key D-254],
`question_groups`, `quiz_random_pool`, `module_access_lock`, `customize_appearance`) cùng số khóa
PRIVATE người nhận đang có và dung lượng họ đang dùng.

Việc thu thập facts (Prisma) nằm ở `src/lib/owner-transfer.ts` (`"server-only"`), tách khỏi lõi thuần
để lõi test được không cần DB.

### 5.1 Bucket 1 — Chặn cứng

Đường phân định (đây là nguyên tắc, không phải danh sách tuỳ ý): **chặn cứng khi trạng thái sau
chuyển giao tiêu vào một quota mức TÀI KHOẢN của người nhận, hoặc khi nó phá một cam kết đã hứa với
học viên; grandfather khi đó chỉ là capacity mức KHÓA.**

Lý do phân định như vậy: `max_private_courses` và `storage_max_mb` là ngân sách toàn cục của một tài
khoản — một khóa nhận về chiếm chỗ vĩnh viễn trong ngân sách đó và ảnh hưởng mọi khóa khác của người
nhận, nên nhận quá hạn mức là đưa **cả tài khoản** vào trạng thái không hợp lệ. Ngược lại
`co_teachers_per_course` và `max_students_per_course` là capacity của riêng một khóa: phần vượt bị
giam trong khóa đó, không tái phân phối được, và chỉ **co lại** được chứ không nở ra (§5.3).

| Mã                           | Điều kiện                                                                                                          | Vì sao chặn                                                                                                                                                                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PRIVATE_QUOTA`              | `visibility === "PRIVATE"` và số khóa PRIVATE của người nhận ≥ `max_private_courses` của họ                        | Khóa PRIVATE trên tài khoản free (hạn mức 0) là trạng thái không hợp lệ. Gate hiện tại chỉ chạy khi khóa _flip vào_ PRIVATE (`src/app/api/courses/[id]/route.ts:94`), nên nếu không chặn ở đây thì transfer là đường lách quota                                         |
| `STORAGE_QUOTA`              | dung lượng đang dùng của người nhận + tổng dung lượng media **có `courseId`** của khóa > `storage_max_mb` của họ   | Đẩy dung lượng sang tài khoản người khác là lạm dụng kinh điển. Ràng buộc trực tiếp với việc chuyển `MediaAsset` ở §7 — chỉ tính đúng phần thực sự chuyển, xem §7.1 về ảnh                                                                                              |
| `CERT_ENABLED_WITH_STUDENTS` | `CourseCertConfig.enabled === true`, khóa đã có ít nhất một `Enrollment`, và người nhận thiếu `course_certificate` | Khóa đã hứa chứng chỉ với học viên đang học. Người được phép huỷ lời hứa đó phải là **người đã hứa**: owner cũ phải tự tắt chứng chỉ trước khi chuyển, chịu trách nhiệm cho quyết định của mình. Không đẩy việc phá cam kết sang cho người nhận làm hộ một cách vô tình |

Blocker được kiểm **hai lần**: lúc owner gửi lời mời (để owner biết trước, không làm người nhận mất
công) và lại lần nữa **bên trong transaction lúc accept** (vì hạn mức, dung lượng, visibility và số
học viên đều có thể đã đổi trong lúc chờ).

### 5.2 Bucket 2 — Cảnh báo, buộc xác nhận tường minh

Người nhận phải thấy danh sách cụ thể (có số liệu thật, không phải câu chung chung) và tick "Tôi đã
đọc và đồng ý" trước khi nút Nhận khóa mở.

| Mã                           | Nội dung hiển thị                                                                                                                                                                                                       |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CERT_DISABLED`              | Khóa đang bật chứng chỉ, gói của anh không có → **hệ thống sẽ tự tắt** tính năng này. Chỉ là cảnh báo khi khóa **chưa có học viên nào ghi danh**; đã có học viên thì đây là blocker `CERT_ENABLED_WITH_STUDENTS` (§5.1) |
| `STUDENT_CAP_BELOW_CURRENT`  | Lớp đang có N học viên, hạn mức của anh là M → học viên hiện tại giữ nguyên, không nhận thêm được                                                                                                                       |
| `COTEACHER_OVER_LIMIT`       | Khóa đang có K trợ giảng (kể cả owner cũ nếu họ ở lại), hạn mức của anh là L → giữ nguyên, **không mời thêm được ai**, và ai bị xoá là mất chỗ vĩnh viễn                                                                |
| `IMAGES_STAY_WITH_OLD_OWNER` | Ảnh đã chèn trong bài học vẫn nằm trong thư viện của giáo viên cũ — nếu họ xoá ảnh khỏi thư viện, ảnh trong khóa sẽ hỏng (§7.1)                                                                                         |
| `QUIZ_ADVANCED_READONLY`     | Câu hỏi có ảnh / biểu đồ / phân loại **hoặc sắp xếp (ORDERING)** / nhóm / random pool sẽ **chỉ đọc** — học viên vẫn làm được nhưng anh không lưu sửa được                                                               |
| `MODULE_LOCK_READONLY`       | Module đang khóa mật khẩu hoặc hẹn giờ: chỉ đọc                                                                                                                                                                         |
| `APPEARANCE_CHANGE`          | Giao diện/skin của khóa sẽ đổi theo tài khoản của anh                                                                                                                                                                   |

### 5.3 Bucket 3 — Giữ nguyên, không đụng

Chứng chỉ đã phát, bài làm, tiến độ học, lượt làm quiz, audit log, nội dung đã lưu, và **proctoring
đang bật**. Đây là mẫu grandfather mà codebase đã dùng sẵn (`getProctorPolicy`,
`src/lib/proctor-config.ts:55`, cố ý không re-check tier của owner).

**Ratchet là thật, không phải giả định.** Grandfather chỉ an toàn nếu phần vượt hạn mức không nở ra
được, và điều đó đã được các route hiện có cưỡng chế: `POST /api/courses/[id]/teachers` đếm
PENDING + ACCEPTED so với `co_teachers_per_course` trên tier của owner
(`src/app/api/courses/[id]/teachers/route.ts:92-95`), nên ở 6 trợ giảng với hạn mức 0 thì người nhận
không mời thêm được ai và mỗi người bị xoá là mất chỗ vĩnh viễn; `POST /api/courses/[id]/enroll` chặn
học viên thứ N+1 theo `max_students_per_course` trên tier owner. Nghĩa là số vượt chỉ đi xuống theo
thời gian. Nếu một ngày nào đó hai route này nới ra thì grandfather ở đây mất chỗ dựa — đó là ràng
buộc phải nhớ, không phải chi tiết triển khai.

### 5.4 Sự bất đối xứng chứng chỉ ↔ proctoring là có chủ ý

Proctoring **giữ nguyên** khi owner mới thiếu tier; chứng chỉ **bị tắt**. Lý do: proctoring đã bật là
một trạng thái tự nó đúng — học viên đang bị giám sát, và không re-check tier chính là để owner bị
downgrade không kẹt. Chứng chỉ thì khác: `CourseCertConfig.enabled === true` mà
`src/lib/cert-service.ts:72` lại kiểm `hasFeatureForTier(owner)` mỗi lần phát, nên cờ bật + tier thiếu
= **hệ thống nói dối học viên**: khóa hứa chứng chỉ, học viên hoàn thành, không có gì được phát, không
lỗi, không log. Tắt cờ biến lỗi im lặng thành trạng thái nhìn thấy được (nguyên tắc 1).

Sự bất đối xứng này phải được ghi vào Decision Log để lần sau không ai tưởng là bug.

---

## 6. Luồng, ràng buộc thủ tục

**Hai bước, người nhận phải chấp nhận.** Không có chế độ chuyển tức thì. Nếu chuyển được mà không cần
chấp nhận thì bất kỳ ai cũng đẩy được khóa vi phạm nội dung hoặc khóa ngốn dung lượng sang tài khoản
người khác.

| Ràng buộc          | Giá trị                                                         | Lý do                                                                                                        |
| ------------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Hết hạn lời mời    | 7 ngày kể từ khi gửi                                            | Lời mời treo vô hạn là rác. Trạng thái chuyển `EXPIRED` được tính lười (khi đọc/khi respond), không cần cron |
| Số lời mời PENDING | tối đa 1 mỗi khóa                                               | Cưỡng chế bằng partial unique index (§4.2); giải quyết luôn race                                             |
| Huỷ                | owner huỷ được bất cứ lúc nào khi còn PENDING                   |                                                                                                              |
| Rate limit         | 5 lần / ngày, khoá theo `courseId`, tên `course-owner-transfer` | Theo mẫu backup (`src/app/api/courses/[id]/backup/route.ts:22`)                                              |
| Cooldown           | 7 ngày kể từ lần `ACCEPTED` gần nhất của khóa                   | Chống chuyền khóa qua lại. **Ngoại lệ duy nhất:** chuyển ngược về đúng owner liền trước được miễn cooldown   |

**Về cooldown:** đề xuất ban đầu là 30 ngày, đã hạ xuống 7 ngày kèm ngoại lệ chuyển-ngược. Lý do: 30
ngày không ngoại lệ sẽ chặn luôn đường sửa sai khi owner chuyển nhầm người, mà thiệt hại đó lớn hơn
trò lạm dụng nó ngăn được. Với ngoại lệ này, ping-pong bị giới hạn ở một lần đi + một lần về mỗi 7
ngày, và mỗi lượt vẫn cần cả hai bên đồng ý cộng audit đầy đủ.

**Điều kiện với người nhận** (kiểm lúc gửi **và** lúc accept):

- Tài khoản tồn tại, `role === "teacher"`. **Không cho chuyển cho admin** — admin bypass mọi ownership
  check (D-196) nên để admin làm owner là biến quyền sở hữu thành vô nghĩa.
- Đã xác thực email, không bị ban.
- Không phải chính owner hiện tại.

---

## 7. Cái gì đi theo, cái gì ở lại

Đây là danh sách phải hiển thị nguyên văn cho cả người gửi và người nhận (nguyên tắc 3).

| Đối tượng                                                                                                     | Xử lý                                                                                                                                                                                                                                                                                                      | Lý do                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Course.ownerId`                                                                                              | **Chuyển**                                                                                                                                                                                                                                                                                                 |                                                                                                                                                                                                                                                                                         |
| `MediaAsset` **có `courseId`** trỏ khóa (video + audio)                                                       | **Chuyển** `ownerId` sang owner mới                                                                                                                                                                                                                                                                        | Để dung lượng đi cùng tài sản, và cắt quyền owner cũ xoá video/audio của khóa đã chuyển                                                                                                                                                                                                 |
| `MediaAsset` **ảnh**                                                                                          | **Không chuyển được** — xem §7.1, đây là hạn chế đã biết                                                                                                                                                                                                                                                   | Ảnh luôn được tạo với `courseId: null`                                                                                                                                                                                                                                                  |
| `Course.seriesId`                                                                                             | **Gỡ về null**                                                                                                                                                                                                                                                                                             | Kệ series là tài sản cá nhân của owner cũ; nếu để nguyên, khóa hiển thị công khai trong series người khác vô thời hạn (validation "chỉ gán series mình sở hữu" chỉ chạy khi _đổi_ seriesId, `src/app/api/courses/[id]/route.ts:78`)                                                     |
| `CourseSetting` của owner cũ                                                                                  | **Copy** 5 field ngoại hình sang row của owner mới: `bgType`, `bgColor`, `bgImage`, `fontScale`, `contentWidth` — đúng tập mà `courseDefaultsFromOwner` (`src/lib/course-settings.ts:36`) coi là "look của khóa". `focusMode` / `hideWidgets` là sở thích cá nhân, **không** copy                          | `resolvePlayerChrome` lấy "look mặc định của khóa" từ row của owner (`src/app/courses/components/player-chrome.ts:51-58`). Không copy thì mọi học viên chưa tự chỉnh sẽ thấy khóa reset về mặc định — vi phạm nguyên tắc 2                                                              |
| `CourseCertConfig.issuerName` / `issuerTitle` / `signatureKey` / `logoKey`                                    | **Xoá**, bắt owner mới khai lại                                                                                                                                                                                                                                                                            | Không thể ký chứng chỉ bằng tên và chữ ký của người không còn dạy. Đây là vấn đề pháp lý, không phải UX                                                                                                                                                                                 |
| `CourseCertConfig.enabled`                                                                                    | **Tắt** nếu owner mới thiếu `course_certificate`                                                                                                                                                                                                                                                           | §5.4                                                                                                                                                                                                                                                                                    |
| Row `CourseTeacher` của người nhận                                                                            | **Xoá**                                                                                                                                                                                                                                                                                                    | Nếu để lại, owner hiện lên trong danh sách trợ giảng của chính mình, và `POST /api/courses/[id]/teachers` sẽ trả `ALREADY_OWNER` một cách kỳ quặc                                                                                                                                       |
| Row `CourseTeacher` cho owner cũ                                                                              | **Tạo** với `status: ACCEPTED` nếu `keepAsCoTeacher`, **bỏ qua quota `co_teachers_per_course`** — nhưng ngoại lệ này bị giới hạn ở **đúng một row, đúng một người (owner cũ), đúng một thời điểm (lúc accept)**, và số trợ giảng sau chuyển giao phải được hiện rõ cho người nhận (`COTEACHER_OVER_LIMIT`) | Người viết ra khóa không nên bị hạn mức của người nhận chặn khỏi nội dung của chính mình. Đây là **lệnh ghi mới vượt hạn mức**, khác về bản chất với grandfather các row cũ, nên phải bị đóng khung chặt: không thể thay thế nếu bị xoá, và ratchet ở §5.3 giữ cho tổng số chỉ đi xuống |
| `Course.shareToken`                                                                                           | **Giữ** nếu owner cũ ở lại làm trợ giảng; **xoá về null** nếu owner cũ rời hẳn (owner mới bật lại được bất cứ lúc nào qua `POST /api/courses/[id]/share`)                                                                                                                                                  | Vô hiệu hoá vô điều kiện sẽ giết link đã phát cho học viên. Vô hiệu hoá khi người cũ rời hẳn là quy tắc "đổi chủ thì đổi credential"                                                                                                                                                    |
| Thông báo cho học viên đã ghi danh                                                                            | **Gửi** qua `createCourseAnnouncement`, trừ khóa DRAFT hoặc khóa không có ai ghi danh                                                                                                                                                                                                                      | GitHub báo watcher, Google báo người được chia sẻ. Chỉ dùng thông báo trong app — **không** gửi email, nên không đụng gate `announcement_email`                                                                                                                                         |
| `CourseProctorConfig`                                                                                         | **Không đụng**                                                                                                                                                                                                                                                                                             | §5.4                                                                                                                                                                                                                                                                                    |
| Chứng chỉ đã phát, `QuizAttempt`, `Submission`, `LessonProgress`, `LessonNote`, `Enrollment`, `AdminAuditLog` | **Không đụng**                                                                                                                                                                                                                                                                                             | Bản ghi lịch sử                                                                                                                                                                                                                                                                         |
| `BankQuestion`                                                                                                | **Không đi theo**                                                                                                                                                                                                                                                                                          | Tài sản cá nhân. Câu hỏi trong quiz đã là snapshot nên khóa chạy bình thường — nhưng phải nói rõ trong UI kẻo owner mới tưởng mất dữ liệu                                                                                                                                               |
| Nội dung bài học trong R2                                                                                     | **Không đụng**                                                                                                                                                                                                                                                                                             | Key theo `courseId`, không theo owner                                                                                                                                                                                                                                                   |
| `CourseInvite.invitedBy`, `CourseTeacher.invitedById`, `Notification.createdBy`                               | **Không đụng**                                                                                                                                                                                                                                                                                             | Tồn đọng vô hại, và là bản ghi lịch sử                                                                                                                                                                                                                                                  |

### 7.1 Hạn chế đã biết: ảnh không đi theo khóa

`POST /api/media/upload-image` **luôn** tạo asset với `courseId: null`
(`src/app/api/media/upload-image/route.ts:66`, kèm comment ghi rõ đây là "known gap" của D-198). Hệ quả:

- `mediaAsset.updateMany({ where: { courseId } })` ở §8.4 **không chuyển được tấm ảnh nào**. Ảnh ở lại
  thư viện của owner cũ, vẫn đếm vào `storage_max_mb` của owner cũ.
- Owner cũ vẫn **xoá được** những ảnh đó. Route DELETE chỉ chặn 409 khi asset đang IN_USE, mà
  `countUsage` cố ý loại ảnh ra vì "an image can be embedded in block JSON that SQL can't read"
  (`src/lib/media-usage.ts:20-25`) — nên ảnh **không bao giờ** bị chặn. Xoá ảnh sẽ làm hỏng ảnh trong
  bài học của khóa đã chuyển.

**Đây là lỗ hổng có sẵn từ D-198, không do transfer tạo ra** (nó đã tồn tại giữa các khóa và giữa
co-teacher với owner). Transfer chỉ làm nó dễ xảy ra hơn. Spec này **không** sửa nó, và lý do là kỹ
thuật chứ không phải né việc:

- Không suy ra được ảnh thuộc khóa nào từ DB: ảnh được nhúng bằng URL trong body ProseMirror ở R2, nên
  muốn biết phải đọc và quét toàn bộ body bài học — đắt và dễ vỡ.
- Gắn `courseId` lúc upload đòi luồn tham số qua 6 call site của `ImagePickerDialog`, trong đó hai chỗ
  nằm sâu trong Tiptap (`src/components/BlockEditor/extensions/ImageNode.tsx:308`,
  `src/components/BlockEditor/Toolbar.tsx:278`) và **một chỗ tuyệt đối không được gắn**:
  `src/app/courses/components/CourseSettingsDialog.tsx:331` là **học viên** tải ảnh nền của riêng mình —
  ảnh đó phải tính vào quota của học viên, không phải của owner khóa. Một thay đổi "gắn courseId cho
  mọi upload ảnh" sẽ âm thầm chuyển quota ảnh nền của học viên sang giáo viên.

**Xử lý trong phạm vi spec này:** khai báo minh bạch thay vì vá nửa vời. Cảnh báo
`IMAGES_STAY_WITH_OLD_OWNER` hiện trên **cả** màn gửi và màn chấp nhận, và nằm trong thông báo hậu
chuyển giao cho cả hai bên, kèm gợi ý tải lại ảnh nếu muốn chắc chắn. Đây đúng mẫu GitHub: chuyển repo
không tự rà deploy key/webhook cho bạn, nó hiện checklist bắt bạn tự rà.

**Việc tiếp theo, ngoài phạm vi (cần spec riêng):** gắn `courseId` cho ảnh upload từ editor bài
học/quiz/khóa học, loại trừ đường `CourseSettingsDialog`, kèm quyết định về việc dịch quota ảnh từ
người upload sang owner khóa (đổi hành vi tính dung lượng, phải được owner chốt riêng). Không gộp vào
đợt này vì nó đổi hành vi tính quota của một tính năng không liên quan tới transfer.

---

## 8. API

Mọi route theo chuẩn sẵn có: `runtime = "nodejs"`, `dynamic = "force-dynamic"`, validate bằng zod trong
`src/lib/validation.ts`, trả `jsonOk`/`jsonError`, catch delegate `handleApiError`.

### 8.1 `src/app/api/courses/[id]/transfer/route.ts`

**`GET`** — owner-only qua `requirePermission(req, "update", "course", { courseId: id, requireOwner: true })`.
Dùng action `"update"` chứ không phải `"read"`: `requirePermission` cho mọi `read` đi qua không kiểm gì,
nên `"read"` sẽ không thực sự chặn ai. Trả lời mời PENDING hiện tại (nếu có, kèm `expiresAt` và email người nhận) + trạng thái cooldown
(`{ blocked: boolean, availableAt: string | null }`).

**`POST`** — owner-only. Body `ownerTransferCreateSchema`:

```ts
z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  keepAsCoTeacher: z.boolean(),
  message: z.string().trim().max(500).optional(),
});
```

Thứ tự xử lý: rate limit → resolve người nhận và kiểm điều kiện §6 → kiểm không có PENDING → kiểm
cooldown → thu thập facts + `evaluateTransfer` → nếu có blocker thì 409 → tạo row PENDING
(`expiresAt = now + 7 ngày`, `fromUserId = course.ownerId` chứ **không** phải id người gọi, để admin
gọi thay owner vẫn đúng) → notification cho người nhận → email → audit `course.transfer.request`.

**`DELETE`** — owner-only. Chuyển PENDING → `CANCELLED`, notification cho người nhận, audit
`course.transfer.cancel`. Idempotent: không có PENDING thì trả `{ cancelled: false }` chứ không lỗi.

### 8.2 `src/app/api/courses/[id]/transfer/preview/route.ts`

**`POST`** — owner-only, body chỉ `{ email }`. Trả `{ recipient, blockers, warnings, effects }` để panel
hiện trước khi owner bấm gửi. Theo mẫu `backup/restore/preview`. Không tạo row, không notification.

### 8.3 `src/app/api/owner-transfers/[id]/route.ts`

**`GET`** — `requireAuth`; chỉ người nhận (hoặc admin) đọc được, ngược lại 404 (không leak sự tồn tại).
Trả thông tin khóa, người chuyển, `keepAsCoTeacher`, `message`, `expiresAt`, và
`{ blockers, warnings, effects }` đánh giá lại tại thời điểm đọc. Đây là nguồn dữ liệu cho màn chấp nhận.

### 8.4 `src/app/api/owner-transfers/[id]/respond/route.ts`

**`POST`** — `requireAuth`, chỉ người nhận. Body `ownerTransferRespondSchema` = `{ action: z.enum(["accept", "decline"]) }`
(giống `teacherInviteRespondSchema` nhưng để riêng, không dùng chung, vì hai luồng sẽ tiến hoá khác nhau).

`decline` → `DECLINED` + `respondedAt`, notification cho owner cũ, audit `course.transfer.decline`.

`accept` → **trước** transaction: đọc row, nếu quá `expiresAt` thì `update` sang `EXPIRED` rồi trả 400
`EXPIRED`. Bước này **phải nằm ngoài** transaction — nếu đặt trong rồi throw thì chính lệnh ghi
`EXPIRED` cũng bị rollback, lời mời quá hạn sẽ mãi ở `PENDING` và chặn mọi lời mời mới bởi partial
unique index (§4.2).

Phần còn lại nằm trong **một** `prisma.$transaction`:

1. Đọc lại row trong transaction: phải còn `PENDING` → nếu không, 400 `ALREADY_RESPONDED`.
2. **Guard đồng thuận:** `course.ownerId === row.fromUserId`. Khác → 409 `OWNER_CHANGED`.
3. Re-validate người nhận: vẫn `role === "teacher"`, không ban → 409 `RECIPIENT_UNAVAILABLE`.
4. **Thu thập lại facts từ đầu** (visibility, số học viên, dung lượng, hạn mức người nhận…) rồi chạy
   lại blockers (§5.1) → 409 `TRANSFER_BLOCKED` kèm danh sách. Tuyệt đối **không** dùng lại kết quả
   đánh giá lúc gửi lời mời hay lúc render màn chấp nhận: trong 7 ngày chờ, owner cũ có thể đã đổi
   visibility sang PRIVATE, upload thêm media, hoặc khóa đã nhận thêm học viên, và tier của người nhận
   có thể đã hết hạn. Snapshot cũ là đường để lọt đúng những trạng thái §5.1 muốn chặn.
5. `course.update`: `ownerId = toUserId`, `seriesId = null`, `shareToken = keepAsCoTeacher ? giữ : null`.
6. `mediaAsset.updateMany({ where: { courseId }, data: { ownerId: toUserId } })` — quét theo `courseId`
   tại thời điểm này nên **tự động bao gồm** cả video/audio upload trong lúc chờ, kể cả row còn
   `status: "UPLOADING"`. Không bao gồm ảnh (§7.1).
7. `courseSetting.upsert` cho `(toUserId, courseId)`, ghi 5 field ngoại hình lấy từ row của owner cũ
   (§7). Nếu owner mới **đã có** row cho khóa này (ví dụ họ từng là trợ giảng và đã tự chỉnh), 5 field
   đó vẫn bị ghi đè: từ giây này row của họ **chính là** look mặc định của khóa, nên giữ nguyên trải
   nghiệm của học viên được ưu tiên hơn sở thích riêng của một người (nguyên tắc 2). `focusMode` /
   `hideWidgets` của họ không bị đụng.
8. `courseCertConfig.update` nếu tồn tại: clear 4 field người ký; `enabled: false` nếu owner mới thiếu
   `course_certificate`. Tới được bước này thì khóa chắc chắn **chưa có học viên nào ghi danh** —
   trường hợp có học viên đã bị blocker `CERT_ENABLED_WITH_STUDENTS` chặn ở bước 4.
9. `courseTeacher.deleteMany({ courseId, userId: toUserId })`.
10. Nếu `keepAsCoTeacher`: `courseTeacher.upsert` cho `fromUserId` với `status: ACCEPTED`,
    `invitedById: toUserId` — **không** kiểm quota.
11. `transfer.update`: `ACCEPTED` + `respondedAt`.
12. `tx.adminAuditLog.create` với action `course.transfer.accept`, resource `"course"`, `targetId` =
    courseId, `detail` = `{ fromUserId, toUserId, keepAsCoTeacher, warnings, effects }`.

Audit **nằm trong transaction**, không dùng `logAdminAction` best-effort sau commit như route media —
vì đây là hành động không thể hoàn tác, mất bản ghi là không chấp nhận được.

Sau commit, best-effort ngoài transaction (lỗi không được làm fail request): notification + email cho
owner cũ; `createCourseAnnouncement` cho học viên nếu `visibility !== "DRAFT"` và có ghi danh.

### 8.5 Bảng mã lỗi

| HTTP | Mã                       | Khi nào                                                                            |
| ---- | ------------------------ | ---------------------------------------------------------------------------------- |
| 400  | `EXPIRED`                | Lời mời quá `expiresAt`                                                            |
| 400  | `ALREADY_RESPONDED`      | Lời mời không còn `PENDING`                                                        |
| 400  | `NOT_TEACHER`            | Người nhận không tồn tại hoặc `role !== "teacher"`                                 |
| 400  | `ALREADY_OWNER`          | Người nhận chính là owner hiện tại                                                 |
| 403  | —                        | Không phải người nhận (`respond`), hoặc không phải owner (`courses/[id]/transfer`) |
| 404  | —                        | Khóa hoặc lời mời không tồn tại, hoặc người gọi không có quyền thấy nó             |
| 409  | `ACTIVE_TRANSFER_EXISTS` | Đã có lời mời PENDING cho khóa                                                     |
| 409  | `TRANSFER_COOLDOWN`      | Trong cooldown, kèm `availableAt`                                                  |
| 409  | `TRANSFER_BLOCKED`       | Có blocker, kèm `blockers[]`                                                       |
| 409  | `OWNER_CHANGED`          | `ownerId` đã đổi giữa lúc mời và lúc accept                                        |
| 409  | `RECIPIENT_UNAVAILABLE`  | Người nhận bị ban hoặc mất role teacher trước khi accept                           |
| 429  | —                        | Vượt rate limit (`RateLimitError` → `handleApiError`)                              |

---

## 9. Giao diện

**Panel gửi — `src/app/teach/components/classroom/OwnerTransferPanel.tsx`**, mount trong
drawer **Cài đặt khóa học** của `CourseEditor` (sau section giao diện), **owner-only** (dùng đúng
cờ `isOwner` sẵn có). Không đặt trong tab Classroom — chuyển quyền là cài đặt cấp khóa, không phải
vận hành lớp (D-264). Nội dung: ô email → gọi preview → hiện blockers (đỏ, chặn nút gửi) và warnings
(vàng) và effects (trung tính) → radio "Ở lại làm trợ giảng" / "Rời hẳn khỏi khóa" → ô ghi chú → nút
gửi mở hộp xác nhận. Khi đã có PENDING: hiện người nhận + thời điểm hết hạn + nút huỷ, ẩn form.

Dùng đúng bộ primitive mà `CoTeachersManager` đang dùng, không thêm cái mới: `ModernTextField`,
`ModernButton`, `ModernAlert`, `ModernChip`, và `ModernDialog` **kèm prop `footer`** cho hộp xác nhận
(repo **không có** `ModernConfirmDialog` — xác nhận là `ModernDialog` + footer, xem
`src/app/teach/components/classroom/CoTeachersManager.tsx:219-240`). Gọi API qua `apiClient`
(`src/utils/api-client.ts`), thông báo qua `useSnackbar`.

**Màn chấp nhận — route mới `/teach/transfers/[id]`**
(`src/app/teach/transfers/[id]/page.tsx` + `OwnerTransferAcceptView.tsx`).

Đây là điểm **không được** bắt chước co-teacher. Luồng co-teacher tái dụng `/teach/courses/[id]` và
detect PENDING (`src/app/teach/courses/[id]/page.tsx:49`), nhưng người nhận transfer **chưa có quan hệ
nào** với khóa nên sẽ bị chặn trước khi tới được view đó. Vì vậy phải có route riêng, chỉ cần
`requireAuth` + kiểm người gọi là `toUserId`.

Nội dung màn: tên khóa, ảnh bìa, người chuyển, ghi chú, số học viên; danh sách blockers / warnings /
effects lấy từ `GET /api/owner-transfers/[id]`; checkbox "Tôi đã đọc và đồng ý với các thay đổi trên"
— nút **Nhận khóa học** chỉ mở khi đã tick và không có blocker; nút **Từ chối** luôn mở.

**Tái dụng component:** chỉ dùng các primitive `Modern*` sẵn có. Nếu một primitive gần đúng nhưng
thiếu prop thì **hỏi owner trước khi mở rộng**, không fork bản gần-giống (quy ước CLAUDE.md).

**Thông báo:** `ctaUrl` của notification trỏ `/teach/transfers/${transferId}`. Bell đã tự điều hướng
theo `ctaUrl` (`src/components/Header/components/HeaderNotificationBell.tsx:137`), không cần sửa gì.

### 9.1 Tab cũ mất quyền giữa phiên

Owner cũ có thể đang mở editor và bấm Lưu sau khi quyền đã chuyển. Không xử lý thì họ nhận 403/404 trần,
tưởng mất mạng, bấm lưu lại nhiều lần.

Xử lý **cục bộ trong handler lưu** của `CourseEditor` / `LessonEditor` / `QuizEditor`: khi một lệnh lưu
trả 403 hoặc 404, hiện toast "Quyền với khóa học này có thể đã thay đổi. Trang sẽ tải lại." rồi
`router.refresh()`.

Hai điều **cố ý không làm**, vì cả hai đều tạo bug ẩn:

- **Không** bắt 403 tập trung trong `apiFetch` (`src/lib/api-fetch.ts`). Rất nhiều thứ khác cũng trả
  403 — module bị khóa, `assertLearner` chặn giáo viên học, chưa ghi danh, `FEATURE_LOCKED` — nên bắt
  chung sẽ reload sai chỗ và cướp luôn modal upsell đang chạy qua đúng cơ chế đó.
- **Không** thêm mã lỗi riêng vào `AuthError` trong `src/lib/auth.ts` ở đợt này. Nó sẽ đúng hơn về mặt
  thiết kế nhưng lan ra mọi route đi qua `requirePermission`, tức là một sweep rủi ro cao cho một lợi
  ích rất hẹp (transfer là sự kiện cực ít xảy ra). Nếu sau này cần phân biệt 403 theo nguyên nhân ở
  nhiều chỗ thì làm thành một thay đổi riêng.

---

## 10. Thông báo & email

Notification qua `createTransactionalNotification` (`src/lib/notifications.ts:202`), `data` mang
`{ courseId, transferId, type: "owner_transfer_*" }`:

| Sự kiện     | Người nhận thông báo                                                                |
| ----------- | ----------------------------------------------------------------------------------- |
| Gửi lời mời | Giáo viên được mời                                                                  |
| Huỷ lời mời | Giáo viên được mời                                                                  |
| Từ chối     | Owner cũ                                                                            |
| Chấp nhận   | Owner cũ                                                                            |
| Chấp nhận   | Học viên đã ghi danh (`createCourseAnnouncement`, trừ DRAFT / không có ai ghi danh) |

**Email:** thêm một template `ownerTransferInviteEmail` vào `src/lib/email/templates.ts`, gửi qua
`sendEmail` (`src/lib/email/index.ts:35`) cho lời mời và cho kết quả gửi tới owner cũ. Đây là điểm
transfer **khác** co-teacher có chủ ý: co-teacher không gửi email, nhưng transfer là hành động không
hoàn tác nên phải có dấu vết ngoài app. Link trong email dựng theo brand của người nhận
(`User.brandId` → `getBrand`), giống cách email xác thực rewrite origin theo brand.

**Hạn chế đã biết, không phải bug:** nội dung notification/email sinh ở server nên hardcode tiếng
Việt, giống lời mời co-teacher hiện tại (`src/app/api/courses/[id]/teachers/route.ts:116`). Server
không có locale của người nhận.

---

## 11. Audit

Đăng ký 4 action mới vào `ADMIN_AUDIT_ACTIONS` (`src/configs/admin-audit-actions.ts`) — kiểu
`AdminAuditAction` sẽ không compile nếu quên:

`course.transfer.request` · `course.transfer.cancel` · `course.transfer.accept` · `course.transfer.decline`

`resource` dùng `"course"` (đã có trong `ADMIN_AUDIT_RESOURCES`). Thêm nhãn i18n
`admin.audits.actionLabels.course_transfer_request` (…) — `actionLabelKey()` biến dấu chấm thành gạch
dưới.

---

## 12. i18n

Namespace `teach.classroom.ownerTransfer.*` trong **cả** `src/i18n/messages/vi.ts` và `en.ts`:

- `title`, `description`, `emailLabel`, `messageLabel`, `keepAsCoTeacher.stay`, `keepAsCoTeacher.leave`
- `send`, `cancel`, `pending`, `expiresAt`, `cooldown`
- `blockers.<code>`, `warnings.<code>`, `effects.<code>` cho từng mã ở §5 — mỗi mã một câu, có chỗ chèn
  số liệu (`{limit}`, `{current}`)
- `accept.*` cho màn chấp nhận: `heading`, `fromTeacher`, `acknowledge`, `acceptCta`, `declineCta`,
  `accepted`, `declined`, `expired`
- `errors.<mã>` cho bảng §8.5
- `ownershipChanged` — nội dung toast ở §9.1

---

## 13. Hệ quả đã biết, chấp nhận

- **Owner cũ chọn "rời hẳn" thì mất luôn quyền xem khóa DRAFT** (`canViewCourse`,
  `src/lib/course-access.ts:26`). Đây là hệ quả đúng của lựa chọn, và màn gửi phải nói rõ.
- **Tab đang mở của owner cũ sẽ stale.** `OwnerEntitlementContext` được seed server-side lúc render
  (`src/app/teach/courses/[id]/page.tsx:84`), nên owner cũ đang mở editor sẽ chỉ nhận 403/404 ở lần
  ghi tiếp theo. Không thêm cơ chế đẩy realtime — reload là đủ.
- **Không cần `refreshUserSessionCache`.** Transfer không đổi `tier` hay `role` của ai (D-122 chỉ áp
  cho hai field đó).
- **Media vẫn nằm trong quota của owner mới sau khi xoá khóa.** `MediaAsset.courseId` là
  `onDelete: SetNull` (`prisma/schema.prisma:865`), nên nếu người nhận xoá khóa thì các row video/audio
  đã chuyển sang họ chỉ mất liên kết khóa (`courseId = null`) chứ không mất, và vẫn đếm vào
  `storage_max_mb` của họ cho tới khi họ tự xoá trong thư viện. Đúng hành vi mong muốn (họ sở hữu file,
  họ quyết định), nhưng cần nói rõ để không bị coi là rò rỉ dung lượng.
- **Xoá khóa không dọn được ảnh** — hệ quả trực tiếp của §7.1.
- **Chuyển khóa cho giáo viên thuộc brand khác** sẽ đổi nhận diện brand của chứng chỉ phát về sau
  (`src/lib/cert-service.ts:116`). Catalog không lọc theo brand nên khóa không biến mất khỏi host nào.
- **Epic multi-tenancy (D-230/D-232) chưa merge** — `tenantId` chưa có trong schema. Khi epic đó vào,
  transfer xuyên tenant phải được xét lại; ghi chú này tồn tại để lần đó không ai bỏ sót.
- **`gradebook_export` và accent của khóa vẫn gate theo tier của _người thao tác_**, không theo owner
  (`src/app/api/courses/[id]/gradebook/export/route.ts:17`,
  `src/app/api/courses/[id]/route.ts:112`). Đây là điểm bất nhất **có sẵn từ trước**, không phải do
  transfer gây ra; spec này không sửa nó.

---

## 14. Kiểm thử

Việc test đang **tạm dừng theo quyết định của owner (2026-07-25)** — cổng duy nhất trước khi push là
`npm run build` + `npm run lint`, cả hai phải xanh.

Ghi nhận khoản nợ test để trả sau, vì đây đúng là loại tính năng D-213 nhắm tới (hành vi rẽ theo vai
trò):

- `owner-transfer-core.ts` là lõi thuần → phủ được từng blocker/warning/effect không cần DB.
- Ma trận vai trò cho `respond`: owner cũ, người nhận, giáo viên thứ ba, co-teacher, admin, student.
- Ma trận trạng thái: PENDING / đã hết hạn / đã respond / `ownerId` đã đổi (`OWNER_CHANGED`).
- Tính nguyên tử: transaction fail giữa đường phải không để `ownerId` đổi mà media chưa chuyển.

---

## 15. Danh sách file

**Thêm mới**

- `prisma/migrations/<timestamp>_course_owner_transfer/migration.sql` (kèm partial unique index viết tay)
- `src/lib/owner-transfer-core.ts` (thuần)
- `src/lib/owner-transfer.ts` (`"server-only"`: thu thập facts + transaction accept)
- `src/app/api/courses/[id]/transfer/route.ts` (GET / POST / DELETE)
- `src/app/api/courses/[id]/transfer/preview/route.ts` (POST)
- `src/app/api/owner-transfers/[id]/route.ts` (GET)
- `src/app/api/owner-transfers/[id]/respond/route.ts` (POST)
- `src/app/teach/transfers/[id]/page.tsx`
- `src/app/teach/components/classroom/OwnerTransferPanel.tsx`
- `src/app/teach/components/classroom/OwnerTransferAcceptView.tsx`

**Sửa**

- `prisma/schema.prisma` (enum + model + 3 quan hệ ngược)
- `src/lib/validation.ts` (`ownerTransferCreateSchema`, `ownerTransferRespondSchema`)
- `src/configs/admin-audit-actions.ts` (4 action)
- `src/lib/email/templates.ts` (1 template)
- `src/app/teach/components/CourseEditor.tsx` (mount panel owner-only + toast §9.1)
- `src/app/teach/components/LessonEditor.tsx`, `src/app/teach/components/QuizEditor.tsx` (toast §9.1)
- `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Cố ý KHÔNG sửa**

- `src/lib/api-fetch.ts` và `src/lib/auth.ts` — lý do ở §9.1.
- `src/app/api/media/upload-image/route.ts` và 6 call site của `ImagePickerDialog` — lý do ở §7.1.

**Tài liệu (cùng một thay đổi, để docs không lệch code)**

- `docs/changelogs.html` — thêm `D-263` vào cuối mảng `DECISIONS[]`, ghi rõ: nguyên tắc quota mức tài
  khoản chặn / capacity mức khóa grandfather (§5.1), blocker `CERT_ENABLED_WITH_STUDENTS`, sự bất đối
  xứng chứng chỉ ↔ proctoring (§5.4), ngoại lệ cooldown (§6), và hạn chế ảnh không đi theo khóa (§7.1)
- `docs/learning-platform-redesign.md` — một dòng về khả năng mới trong phần capabilities
- `docs/auth.md` — ghi chú `Course.ownerId` không còn bất biến, và transfer là owner-only + admin bypass
- MEMORY.md — một dòng chỉ mục về trạng thái epic

**Không cập nhật blueprint** (`docs/html/03-*`, `docs/md/03-*`): mô hình RBAC không đổi (vẫn owner +
co-teacher ACCEPTED + admin), spec này chỉ thêm một đường ghi lên `ownerId`. Theo update policy tiết
kiệm trong CLAUDE.md, đây không phải "large/structural technical shift".
