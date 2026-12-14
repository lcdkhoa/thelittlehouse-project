# PROJECT_MEMORY — bản chụp trí nhớ dự án cho agent không dùng hệ sinh thái Claude

> Snapshot lập ngày **2026-10-13** bởi Claude, từ memory cá nhân của owner (nằm **ngoài** repo,
> agent khác không đọc được). Đây là **nguồn thứ cấp**. Khi mâu thuẫn với code, spec, `AGENTS.md`,
> `docs/changelogs.html` thì **những thứ đó thắng**. Mục nào bạn dùng để quyết định thì tự kiểm lại
> bằng grep/lệnh trước.
>
> Cập nhật file này khi trạng thái dự án đổi (mục 1). Claude giữ memory gốc; khi owner mở phiên
> Claude, phiên đó chép thay đổi quan trọng vào đây.

## 1. Trạng thái dự án (cập nhật 2026-11-16)

- **Sản phẩm:** LMS cho giáo viên, mô hình **Moodle** (lớp, sổ điểm, bài tập, ngân hàng câu hỏi),
  vỏ học viên kiểu **Coursera**, bán **SaaS** theo gói (free/premium/ultra). Khi hai mô hình mâu
  thuẫn, **Moodle thắng**. Giáo viên có toàn quyền trong lớp của mình. Đọc đầu `AGENTS.md`.
- **Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, Prisma 7 / PostgreSQL (Supabase,
  schema `littlehouse`, DB **dùng chung** với app khác), Better Auth, Tiptap, Cloudflare R2.
- **Production:** Oracle Cloud, Docker Compose. Deploy **chỉ** bằng tag `*-v*` hoặc
  `workflow_dispatch`. **Push nhánh không deploy.** Không có nhánh `release`: "merge release" =
  merge `master` → `deploy/oracle` rồi đánh tag — **việc của owner**. Tag mới nhất
  `prod-v1.12.0-2026` (2026-11-15).
- **Decision Log mới nhất:** D-455 (2026-11-16) — rà soát toàn codebase (bảo mật, auth, RBAC, DB,
  token, component), lập bốn skill chủ đề `database` / `rbac` / `auth` / `component-reuse`, gỡ 231
  file tài liệu cũ, cập nhật `docs/`.
- **Hướng owner nêu 2026-11-16 (chưa thành quyết định):** chuẩn hoá để làm nền tảng + white-label
  tự phục vụ cho giáo viên / trung tâm. Khoảng cách đã đo ở `docs/learning-platform-redesign.md`
  §7.2. Không tự bắt đầu việc nào theo hướng này.
- **Đã xong, đã lên production (`prod-v1.12.0-2026`):**
  - Revamp UI **"Lề vở"** (D-433→449, merge `eb0845a6`): trang đầu theo vai (`homeFor`), khung
    riêng cho `/teach`, `/my-learning`, `/admin`; màn Chấm bài, Sổ điểm, Hôm nay của giáo viên và
    học sinh, học thử bài đầu, khu tài khoản + thanh toán, khu quản trị, Sức khoẻ hệ thống.
  - **Khung làm việc v2** (D-450→453, merge `4df7d2d7`): một rail dùng chung `AppRail` cho cả ba
    khu (nhớ trạng thái bằng cookie `lh_rail`), Hôm nay của giáo viên, bàn soạn bài
    `/teach/lessons/[id]`.
- **Việc đang làm:** đợt gia cố 1 (`docs/superpowers/specs/2026-11-16-hardening-wave-1-design.md`)
  — đóng các lỗ ở `docs/auth.md` §9. Chỉ bắt đầu khi controller đưa brief.
- **Không rollback về tag trước D-420** sau khi giáo viên đã tạo câu CHOICE: bản cũ xoá `choice`
  khi giáo viên lưu lại cấu hình (D-424).

## 2. Quyết định của owner (không suy ra được từ code)

1. **Thuật ngữ (D-419):** loại bài `quiz` = **"Bài kiểm tra"** (tự chấm); `assignment` = **"Bài
   tập"** (giáo viên chấm). "Trắc nghiệm" **chỉ** dùng cho dạng câu hỏi chọn đáp án.
2. **Bài tập nhiều câu (D-256):** mở rộng ASSIGNMENT thay vì thêm câu viết vào QUIZ, vì phần "giáo
   viên chấm" chỉ có ở ASSIGNMENT. Câu hỏi thay vai trò rubric (không có cả hai). Đếm từ chỉ cảnh
   báo. Gợi ý mẫu (`sample`/`explanation`) mở khi đã nộp **hoặc** đã đóng hạn. Miễn phí.
3. **Câu CHOICE (D-420, 2026-10-13):** chấm tay toàn bộ, không chấm tự động; giới hạn hỗ trợ cả ký
   tự lẫn số từ và chỉ cảnh báo; **không** lưu nháp đợt này.
4. **Vai (D-435 thay D-409; D-440):** implementer là OrcaRouter khi gọi được model free, không thì
   agy; controller và reviewer 4 vai đều là Claude Opus effort high. Cơ chế giao việc:
   `docs/agent-handbook/CONTROLLER.md`.
5. **Nhánh `deploy/*` bất khả xâm phạm.** Không xoá, không force-push, không commit thẳng — kể cả
   khi nó trông "đã merged".
6. **Ngưỡng test:** code mới ~70% coverage là đủ merge. **Không bao giờ** hạ `coverage-baseline.json`
   hay floor 90% trong `vitest.config.ts`.
7. **i18n:** mọi chữ người dùng thấy có cả `vi` và `en`, không hardcode.
8. **Không chèn khối `nextjs-agent-rules` vào `AGENTS.md`/`CLAUDE.md` (D-424).** `next dev` tự thêm
   khối đó vào `AGENTS.md`; hai file này chỉ mang tính chỉ dẫn. Thấy nó trong `git status` thì
   `git checkout -- AGENTS.md` (sau khi chắc diff chỉ có khối đó), không commit.
9. **Admin vượt mọi phạm vi** (thấy mọi khoá, kể cả khoá riêng tư dùng để đo layout `qa-layout`).
10. **Storybook là mẫu chuẩn của component dùng chung (D-480).** "Dùng chung" = mọi
    `src/components/Modern*` (gồm `ModernAppPage`, `ModernPageContainer`, `ModernPageHeader`,
    `ModernLoadingOverlay`, đổi tên 2026-12-09). Component dùng chung mới phải đặt tên `Modern*` và
    có story.

## 3. Bẫy môi trường & công cụ (đã gặp thật)

| Bẫy                                              | Triệu chứng                                                                                 | Cách xử lý                                                                                                                                                                                                |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CRLF                                             | `npm run format:check` báo ~873 file                                                        | Bỏ qua `format:check`; tin `npm run lint`. Chỉ `npx prettier --write <file đã sửa>`. **Cấm** `npm run format`.                                                                                            |
| `.next/dev/types` cũ                             | `tsc --noEmit` chỉ báo 2 lỗi cú pháp rồi **bỏ qua kiểm ngữ nghĩa toàn repo** ⇒ "xanh" giả   | Xoá `.next/dev/types` rồi chạy lại. Build báo type lỗi ở route đã xoá ⇒ xoá `.next`.                                                                                                                      |
| `prisma migrate dev`                             | Luôn hỏng ở shadow DB; không chạy được non-interactive                                      | Viết tay SQL dưới `prisma/migrations/<ts>_<name>/` rồi `npm run db:migrate:deploy` — **chỉ khi owner cho phép** (DB thật, dùng chung).                                                                    |
| Sửa `schema.prisma`                              | Kiểu client cũ                                                                              | `npm run db:generate`.                                                                                                                                                                                    |
| Test save-flow chập chờn                         | Timeout 5000ms ở `QuizEditor.test.tsx` / `CourseEditor.test.tsx`, nặng hơn khi `--coverage` | Chạy lại một lần trước khi kết luận. Không phải hồi quy nếu chỉ chúng đỏ.                                                                                                                                 |
| File test không khớp project                     | `npx vitest run <file>` in "No test files found", full suite bỏ qua im lặng                 | `vitest.config.ts` chia `unit` (`src/lib/**/*.test.ts`…, chỉ `.ts`) và `dom` (`src/components/**`, `src/hooks/**`, `src/contexts/**`, `src/app/**/*.test.tsx`…). Chạy riêng file mới và **nhìn số test**. |
| `npx vitest --reporter=basic`                    | Lỗi ERR_LOAD_URL ở vitest 4                                                                 | Chạy không cờ reporter.                                                                                                                                                                                   |
| Stop hook `test:new-files` / `test:layout-guard` | Chỉ soi file **chưa commit**                                                                | Xanh sau khi commit không chứng minh gì. Chạy tay trước commit.                                                                                                                                           |
| Dev server mồ côi                                | `next dev` bị dừng nhưng cổng 3000 vẫn nghe; sau `build` nó sập (đăng nhập 500)             | Dừng theo PID của tiến trình đang nghe cổng 3000 (`Get-NetTCPConnection -LocalPort 3000`), không chỉ dừng `npm`.                                                                                          |
| Message commit nhiều dòng                        | Subject sai khi dùng cú pháp PowerShell trong Bash                                          | Viết ra file, `git commit -F <file>`.                                                                                                                                                                     |
| Môi trường đổi nhánh giữa phiên                  | Commit nhầm lên `master`                                                                    | `git branch --show-current` **trước mỗi commit**.                                                                                                                                                         |

## 4. Bẫy test — "xanh rỗng" (đã cắn ít nhất 4 lần)

Một assertion chỉ có giá trị bằng khả năng nó **đỏ được**.

1. **Mock `t: k => k`** (rất nhiều suite có): mọi so sánh key i18n thành so chuỗi với chính nó ⇒
   key **không tồn tại** vẫn xanh. Suite dùng `renderWithProviders` (`test/render.tsx`, locale thật,
   mặc định `en`) thì assert thẳng câu tiếng Anh — vừa đúng vừa bắt được key thiếu.
2. **`el.style.x` với style từ `sx`**: luôn rỗng (sx thành class Emotion). Dùng `getComputedStyle(el)`.
   jsdom **không** áp default của MUI, nên so hai giá trị resolved có thể xanh giả.
3. **Assert phủ định** (`not.toBeInTheDocument`) cho thứ không bao giờ render: xanh kể cả khi tính
   năng bị xoá. Assert **cái thay thế** nó.
4. **Test layout trong jsdom**: jsdom trả 0 cho mọi số đo. Hỏng layout chỉ bắt được bằng
   `npm run test:layout` (trình duyệt thật). D-392: 8240 test xanh khi trang học bài hỏng hoàn toàn.
5. **Test đỏ ở chỗ mình không đụng**: thường do copy-edit i18n (`vi.ts`) của người khác. Soi
   `git log` của file đó trước khi sửa gì.
6. **Test hình-dạng-vỏ app đỏ = lệnh đi RÀ**, không phải lệnh sửa assertion (D-390 → D-392).

Quy tắc: test viết sau code (xanh ngay) ⇒ **đột biến code sản phẩm** để thấy nó đỏ rồi hoàn tác.

## 5. Bẫy code của mảng Bài tập (ASSIGNMENT) — đọc trước khi sửa

- `assignmentSchema` (`src/lib/validation.ts`) **không được** có `.refine()` ở cấp trên:
  `course-backup-schema.ts` gọi `.extend()` lên nó. Luật liên-field nằm ở cấp câu hỏi hoặc trong route.
- Sao lưu/phục hồi khoá học (`course-backup-export.ts`, `course-backup-restore.ts`) **liệt kê cột
  tường minh**. Cột DB mới không tự vào snapshot. (Field mới trong cột JSON `questions` thì đi theo.)
- `GET /api/lessons/[id]/assignment` và `GET /api/lessons/[id]/submissions` trả **cả hàng** cho
  giáo viên; với học sinh phải qua `stripQuestionHints`, hàm này liệt kê field **tường minh**.
- `PATCH /api/submissions/[id]`: điểm từng câu khớp theo `questionId`.
- Route PATCH lesson: `data.type` không bao giờ `undefined` (`.partial()` vẫn áp `.default("READING")`).
- Bài nộp lưu trong R2; hàng DB là nguồn sự thật cho "có tồn tại". Thân bài nộp nhiều câu là
  `{ answers: { [questionId]: value } }`; bài kiểu cũ là một doc Tiptap trần.
- Học viên tự do (lớp OPEN) nộp được phần chữ, không đính tệp. Giáo viên không nộp (`assertLearner`).
- Chế độ "mô phỏng học sinh" (`simulate`, D-349) không được gọi mạng ghi dữ liệu.

## 6. Nơi tìm thông tin

| Cần biết                       | Đọc ở đâu                                                                                                                                |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Luật repo                      | `AGENTS.md`                                                                                                                              |
| Quyết định + lý do             | `docs/changelogs.html` (grep `D-###`; đừng đọc cả file)                                                                                  |
| Kiến trúc tổng                 | `docs/learning-platform-redesign.md`                                                                                                     |
| Auth / RBAC                    | `docs/auth.md`, `src/lib/auth.ts`                                                                                                        |
| Gói / tính năng trả phí        | `.agents/skills/entitlements/SKILL.md`, `src/configs/features.ts`                                                                        |
| Lớp học / sổ điểm              | `docs/learning-platform-redesign.md` §1.2–§1.3, §7.1 (spec gốc: git)                                                                     |
| Luật DB / route / auth / UI    | `.agents/skills/{database,rbac,auth,component-reuse}/SKILL.md`                                                                           |
| Mục lục tài liệu               | `docs/README.md`                                                                                                                         |
| Thiết kế giao diện             | `docs/design_philosophy.md`                                                                                                              |
| Mẫu dùng component dùng chung  | `src/components/Modern*/<Name>.stories.tsx`; xem bằng `npm run storybook` (cổng 6006)                                                    |
| Spec/plan các đợt              | `docs/superpowers/specs/`, `docs/superpowers/plans/` — file trước 2026-11-16 đã gỡ khỏi cây (D-455); đọc bằng `git show 0043196f:<path>` |
| Danh sách file chịu lực layout | `scripts/check-layout-guard.ts`                                                                                                          |
