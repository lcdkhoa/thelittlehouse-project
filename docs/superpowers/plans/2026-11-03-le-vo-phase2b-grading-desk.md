# Đợt 2b "Lề vở": màn Chấm bài — Implementation Plan

> **For agentic workers:** implementer là agy theo D-435, đọc `docs/agent-handbook/ANTIGRAVITY.md` trước. Bước **[Controller]** do
> Claude Opus effort high làm. Bước **[Owner]** do owner làm.

**Goal:** một màn chấm toàn trang có J/K, trả bài rồi sang em tiếp, lời phê mẫu, nhắc nộp bài và chữ tay cho lời phê.

**Architecture:** route mới `/teach/grading/[lessonId]` (server: quyền + dữ liệu bài; client: `GradingDesk` 3 cột dùng lại API
submissions hiện có). Bảng `CommentTemplate` + API CRUD theo chủ sở hữu. API nhắc nộp tính danh sách quá hạn ở server, chống lặp
qua thông báo đã gửi. Route cũ chuyển hướng.

**Spec:** `docs/superpowers/specs/2026-11-03-le-vo-phase2b-grading-desk-design.md`.

## Global Constraints

- Nhánh `feat/le-vo-phase2-teacher-desk`. Không merge.
- **Migration viết tay, không chạy.** agy và controller KHÔNG chạy `db:migrate:*`, `db:push`, seed. `npm run db:generate` được phép (chỉ
  đọc schema, sinh client).
- Mọi ghi qua `requirePermission`; lỗi qua `handleApiError`; zod ở `src/lib/validation.ts`; route DB có `runtime = "nodejs"`,
  `dynamic = "force-dynamic"` (CLAUDE.md).
- Tái dùng, không nhân bản: phần hiển thị bài làm và logic điểm của `SubmissionsManager` được tách ra dùng chung, không chép.
- Chữ vi/en đủ cặp, thuật ngữ D-433; không hardcode màu/bo góc/cỡ chữ; `test:style-literals` không tăng; mọi input có `id` + nhãn.
- agy không đọc/in `.env*`, không chạy `next dev`/`start`/`build`/`test:layout`/`test:visual`. Không `npm run format`. Commit
  `lcdkhoa <lcdkhoa@hotmail.com>`, không `Co-Authored-By`. Mỗi task bắt đầu bằng hội thoại agy mới nếu task trước dài.

## Review Focus

1. Co-teacher PENDING gọi API nhắc hoặc mở màn chấm ⇒ 403. Task 2, Task 4 có test.
2. Học viên tự học (lớp OPEN) không bao giờ bị nhắc; học sinh lớp có hạn riêng (override) chỉ bị nhắc khi qua hạn của lớp mình. Task 2.
3. Bấm "Nhắc" hai lần liền ⇒ lần hai `skipped`, không gửi trùng. Task 2.
4. J/K khi đang gõ lời phê không được đổi học sinh (mất chữ đang gõ). Task 4.
5. `ctaUrl` cũ đã lưu trong DB vẫn mở đúng bài. Task 4 (chuyển hướng giữ query).

---

### Task 0: [Controller] Commit spec + plan (FIX_BASE); `agy-doctor`; ledger `.superpowers/sdd/le-vo-phase2b/progress.md`.

### Task 1: Bảng và API lời phê mẫu

**Files:** Modify `prisma/schema.prisma` (model `CommentTemplate`, quan hệ ngược trên `User`); Create
`prisma/migrations/<timestamp>_comment_templates/migration.sql` (theo khuôn migration gần nhất trong thư mục); Modify `src/lib/auth.ts`
(`Resource` thêm `"comment_template"`), `src/lib/validation.ts` (schema tạo: `text` trim, 1–500 ký tự); Create
`src/app/api/comment-templates/route.ts` (GET, POST), `src/app/api/comment-templates/[id]/route.ts` (DELETE), test cùng thư mục.

- [ ] Test đỏ theo vai: teacher GET chỉ thấy mẫu của mình; POST tạo được; POST mẫu thứ 51 ⇒ lỗi nghiệp vụ (khoá i18n); text rỗng hoặc
  > 500 ⇒ 400 có `field: "text"`; DELETE mẫu của người khác ⇒ 403; student GET/POST ⇒ 403; khách ⇒ 401; admin thao tác mẫu của chính mình.
- [ ] Implement; `npm run db:generate`; typecheck. Commit `feat(grading): lời phê mẫu theo giáo viên (D-433)`.

### Task 2: Danh sách quá hạn và API nhắc nộp

**Files:** Modify `src/lib/teacher-hub.ts` (hàm `getOverdueStudentsForLesson(user, lessonId, now)` dùng ĐÚNG luật quá hạn đang dùng cho
`OVERDUE` của `getAttentionItems` — tách phần chung ra, không viết lại khác đi); Create `src/app/api/lessons/[id]/reminders/route.ts` +
test; `vi.ts`, `en.ts` (tiêu đề và nội dung lời nhắc).

**Interfaces — Produces:**
`getOverdueStudentsForLesson(user: HubUser, lessonId: string, now: Date): Promise<{ userId: string; name: string | null; dueAt: Date }[]>`.
`POST /api/lessons/[id]/reminders` → `{ success: true, data: { sent: number, skipped: number } }`.

- [ ] Test đỏ: chỉ thành viên MANAGED ACTIVE quá hạn theo `resolveDueAt` của lớp mình; học viên OPEN không có; người đã nộp không có;
      lớp có override hạn muộn hơn chưa bị tính. API: chủ khoá, co-teacher ACCEPTED, admin ⇒ gửi; co-teacher PENDING, student ⇒ 403;
      gửi lần hai trong 24 giờ ⇒ `skipped`; `userIds` chứa id không quá hạn ⇒ bị bỏ; thông báo có `data.kind = "submission_reminder"`.
- [ ] Implement. Commit `feat(grading): nhắc nộp bài cho học sinh quá hạn (D-433)`.

### Task 3: Chữ tay Playpen Sans

**Files:** Modify `src/app/layout.tsx` (chịu lực — chỉ thêm khai báo font + class), `src/styles/theme.ts` (`--lh-font-hand`), nơi học sinh
xem điểm + lời phê của Bài tập (tìm trong `src/app/courses/components/`), test của nơi đó.

- [ ] `Playpen_Sans({ subsets: ["latin", "vietnamese"], weight: ["400", "600"], display: "swap", variable: "--font-hand" })`.
- [ ] Test: khối kết quả của học sinh render điểm và lời phê trong phần tử có `fontFamily` là `var(--lh-font-hand)` (assert qua
      thuộc tính/`sx` thực tế mà test làm được; nếu jsdom không đọc được style Emotion thì gắn `data-hand` và assert thuộc tính đó).
- [ ] Commit `feat(font): chữ tay cho điểm và lời phê (D-433)`.

### Task 4: Màn Chấm bài

**Files:** Create `src/app/teach/grading/[lessonId]/page.tsx` (+ test), `src/app/teach/components/grading/GradingDesk.tsx` (+ test) và
các mảnh con; tách phần hiển thị bài làm + logic điểm của `SubmissionsManager.tsx` ra module dùng chung trong
`src/app/teach/components/grading/`; Modify `src/app/teach/classroom/[courseId]/lessons/[lessonId]/page.tsx` (thành chuyển hướng giữ
`submission`, `student`); đổi link ở mọi file liệt kê trong spec §2 sang `/teach/grading/<lessonId>` (giữ query); `ctaUrl` thông báo "có bài
nộp" ở `api/lessons/[id]/submissions/route.ts`. Xoá `SubmissionsManager.tsx` nếu không còn ai dùng (kiểm cả `teach/lessons/[id]/submissions`).

- [ ] Test đỏ:
  - Trang: chủ khoá, co-teacher ACCEPTED, admin vào được; co-teacher PENDING, student bị chặn (dùng `requireClassroomAccess` như trang cũ);
    bài không phải Bài tập ⇒ `notFound`.
  - Route cũ chuyển hướng tới `/teach/grading/<lessonId>?submission=x` giữ query.
  - `GradingDesk`: thứ tự danh sách (chờ chấm trước); J chọn em kế, K em trước; J/K KHÔNG chạy khi focus trong `textarea`/`input`;
    "Trả bài, sang em tiếp theo" gọi PATCH `status: "GRADED"` rồi chọn em chờ chấm kế tiếp; hết em ⇒ ở lại và hiện câu đã chấm xong;
    chọn học sinh chưa nộp ⇒ có nút "Nhắc nộp bài" gọi API Task 2 và hiện kết quả `sent/skipped`; bấm lời phê mẫu ⇒ chèn vào ô; "Lưu làm mẫu"
    gọi POST; đúng một nút chính trên màn.
- [ ] Implement theo spec §5–§6. Commit `feat(grading): màn Chấm bài toàn trang (D-433)`.

### Task 5: [Controller] Kiểm tra cuối

- [ ] `agy-trace --audit`; soát migration SQL bằng mắt (chỉ CREATE TABLE + index + FK trong schema `littlehouse`, không DROP).
- [ ] Cổng: lint, typecheck, `test:i18n`, `test:input-labels`, `test:new-files`, `test:style-literals`, `npm test`, build.
- [ ] Build + `next start`; `npm run test:layout` hai lượt (layout.tsx đổi); bộ so ảnh: font chữ tay không đổi trang nào ngoài nơi dùng nó.
- [ ] **[Owner]** chạy `npm run db:migrate:deploy` khi duyệt; trước đó màn chấm chạy được nhưng lời phê mẫu sẽ lỗi vì thiếu bảng — controller
      chỉ mở màn chấm trên trình duyệt sau bước này, và chỉ trên dữ liệu có sẵn.
- [ ] Review Opus 4 vai, tối đa 3 vòng. Decision Log D-439 + memory. Không merge.
