# Feature spec tầng A — miền thử Classes & rosters

- Ngày: 2026-12-10 · Trạng thái: **owner duyệt hướng 2026-12-10** ("làm đi rồi tôi duyệt") · Decision Log dự kiến: D-483
- Bối cảnh: dự án 2 chuẩn hoá FE/BE, thứ tự B → A → C. Tầng B xong (D-482, PR #31): `docs/api/`
  có ma trận quyền 224 handler + ERD 10 miền. Tầng A dựng trên đó.
- Skill implementer phải nạp: `learning-platform` (mô hình lớp — D-287→D-294), `rbac`, `entitlements`
  (ghế/seat D-288, co-teacher), `database`, `legal-compliance` (không chép dữ liệu thật vào tài liệu).

## 1. Ý định

Tầng A là **feature spec viết tay, tiếng Anh**, cho dev, BA, agent AI và bên audit. Mỗi spec trả lời:
tính năng làm gì, cho ai, theo luật nào, và **mỗi vai thấy gì** — bằng kịch bản Given/When/Then.

**Owner chốt 2026-12-10: spec mô tả app ĐANG chạy thế nào (as-is).** Mọi kịch bản phải có bằng chứng
trong repo. Chỗ code lệch với Decision Log / North Star **không** được sửa trong spec: ghi thành
**open question**, controller mở issue. Spec không phải nơi thiết kế tính năng mới.

Miền thử: **Classes & rosters** (lõi Moodle, nhiều nhánh theo vai nhất). Miền thử chốt khuôn mẫu và
script kiểm; 9 miền còn lại làm sau, mỗi miền một PR.

## 2. Mục tiêu / không làm / phản mục tiêu

**Mục tiêu**

- G1. `docs/product/README.md`: luật as-is, khuôn spec, cú pháp bằng chứng, cách chạy script kiểm, mục lục.
- G2. `GLOSSARY.md` ở gốc repo, khởi đầu bằng thuật ngữ miền thử.
- G3. Sáu spec `docs/product/features/F-001…F-006` (mục 4).
- G4. `npm run docs:specs:check` — script kiểm **máy móc** mọi bằng chứng và mọi endpoint được nhắc tới.

**Không làm**

- Spec cho 9 miền còn lại. Sửa code `src/`. Sửa hành vi sai tìm thấy (⇒ issue).
- Gắn script kiểm vào CI (tầng C).
- `CourseInvite` + link chia sẻ (`/api/courses/{id}/invites`, `/share`): ERD xếp `CourseInvite` vào miền
  này, nhưng về nghiệp vụ là **truy cập khoá học** ⇒ để cho miền Catalog & content.

**Phản mục tiêu**

- Kịch bản không có bằng chứng, hoặc bằng chứng trỏ tới thứ không tồn tại (agy từng bịa — D-446).
- Spec "sửa" hành vi trong câu chữ: viết điều code không làm vì Decision Log nói thế.
- Chép dữ liệu thật (email, tên học sinh, id production) vào ví dụ. Ví dụ dùng tên giả rõ ràng.

## 3. Khuôn spec — `docs/product/features/F-NNN-<slug>.md`

Thứ tự mục cố định (script kiểm sự có mặt):

1. `# F-NNN <Title>` + dòng `Domain: Classes & rosters` + `Status: as-is (verified <YYYY-MM-DD>)`.
2. `## Summary` — 2–5 câu.
3. `## Roles` — bảng 4 vai `student`, `teacher-owner`, `co-teacher`, `admin` (+ `anonymous` nếu liên quan):
   mỗi vai **hoặc** "see S-…" **hoặc** `not applicable — <lý do>`. Không vai nào bỏ trống.
4. `## Rules` — `BR-NNN-k` một câu mỗi luật, mỗi luật có `Evidence:`.
5. `## Scenarios` — mỗi kịch bản:

   ```
   ### S-NNN-k <title>
   Role: <student | teacher-owner | co-teacher | admin | anonymous>
   Given …
   When …
   Then …
   Evidence:
   - test: <path> › <tên test, đúng chữ trong it()/test()>
   - code: <path>#<symbol>
   ```

6. `## Endpoints` — bảng `METHOD /api/...` mà tính năng dùng (phải có trong `docs/api/permission-matrix.json`).
7. `## Data` — model Prisma liên quan (tên khớp ERD).
8. `## Open questions` — `OQ-NNN-k`: chỗ code lệch D-### / North Star, hoặc hành vi không có test.
   Trống thì ghi `None.`

**Cú pháp bằng chứng** (một dòng một bằng chứng, trong khối `Evidence:`):

- `code: <path>#<symbol>` — symbol (function / const / class / export) khai báo trong file đó. Không dùng
  số dòng: số dòng trôi theo từng commit.
- `test: <path> › <chuỗi>` — chuỗi xuất hiện nguyên văn trong một lời gọi `it(`/`test(`/`describe(` của file.
- `decision: D-NNN` — tồn tại trong `docs/changelogs.html`.
- `endpoint: METHOD /api/...` — có trong `permission-matrix.json`.

Mỗi kịch bản cần **ít nhất một** `test:` hoặc `code:`. Ưu tiên `test:` — test là bằng chứng hành vi.

## 4. Sáu tính năng của miền thử

| ID    | Tính năng                                                                                                                         | Endpoint chính                                                                                                              | Lib chính                                          |
| ----- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| F-001 | Classes: lớp OPEN tự học + lớp MANAGED, vòng đời (tạo, sửa, kết thúc, xoá), ghế (D-288)                                           | `/api/courses/{id}/classes`, `/api/classes/{id}`                                                                            | `class-service`, `class-lifecycle`, `class-seats*` |
| F-002 | Roster & lời mời vào lớp: thêm học sinh đã ghi danh, email lạ thành `ClassInvite`, nhận/từ chối, gỡ thành viên, reset tiến độ lớp | `/api/classes/{id}/members*`, `/invites`, `/reset-progress`, `/api/class-invites*`                                          | `class-roster`, `class-invite-service`             |
| F-003 | Mã học sinh theo lớp (D-461)                                                                                                      | `/api/classes/{id}/student-codes`                                                                                           | (tìm từ route)                                     |
| F-004 | Lịch riêng theo lớp (ghi đè mở/khoá theo lớp, dời lịch)                                                                           | `/api/classes/{id}/schedule*`                                                                                               | `class-schedule*`                                  |
| F-005 | Co-teacher (mời, nhận, gỡ) + chuyển quyền chủ khoá                                                                                | `/api/courses/{id}/teachers*`, `/api/teacher-invites/{id}/respond`, `/api/courses/{id}/transfer*`, `/api/owner-transfers/*` | `owner-transfer*`                                  |
| F-006 | Buổi học trực tuyến (live session)                                                                                                | `/api/courses/{id}/sessions`, `/api/sessions/{id}`                                                                          | `live-session-class`                               |

Implementer được tách/gộp nếu code cho thấy ranh giới khác — phải nói lý do trong digest; số ID giữ liên tục.

## 5. Script kiểm — `scripts/docs/spec-check.ts`

- Đọc `docs/product/features/*.md` + `GLOSSARY.md`.
- Kiểm: đủ mục theo thứ tự mục 3; `Roles` có đủ 4 vai; mỗi kịch bản có `Role:` hợp lệ, `Given/When/Then`,
  ≥ 1 bằng chứng `test:`/`code:`; mọi bằng chứng giải được (file tồn tại; symbol khai báo trong file —
  dùng TypeScript compiler API như `api-guards.test.ts`; chuỗi test có trong một lời gọi
  `it/test/describe`; D-### có trong Decision Log; endpoint có trong ma trận); ID không trùng.
- In báo cáo theo file; thoát mã ≠ 0 khi có lỗi. Có `.test.ts` (luật repo) với spec giả trong chuỗi.
- `package.json`: `"docs:specs:check": "tsx scripts/docs/spec-check.ts"`.

## 6. Glossary — `GLOSSARY.md`

Mỗi mục: thuật ngữ, định nghĩa một–hai câu, tên trong code (model / enum / hàm), nguồn (D-### hoặc
`code:`). Khởi đầu với thuật ngữ miền thử (Class, OPEN class, MANAGED class, roster, seat, class invite,
co-teacher ACCEPTED, owner transfer, student code, schedule override, live session…). Spec dùng đúng
chữ trong glossary.

## 7. Kiểm và review

- Controller: chạy `docs:specs:check`; đọc **từng** kịch bản đối chiếu bằng chứng (script chỉ chứng
  minh bằng chứng tồn tại, không chứng minh nó nói đúng điều kịch bản nói); đột biến script.
- Reviewer 4 vai (max 3 vòng); vai BA soi đủ 4 vai và luật Moodle (D-287→D-294, D-288, D-307).
- Open question ⇒ controller mở issue, ghi số issue vào spec.

## 8. Để lại cho implementer

Câu chữ, số kịch bản mỗi tính năng (đủ để phủ mọi nhánh theo vai và mọi luật), cách tổ chức script.
