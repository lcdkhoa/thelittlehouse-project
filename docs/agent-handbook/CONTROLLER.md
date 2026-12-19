# CONTROLLER — cách phiên Claude giao việc code cho agent khác

> Đọc file này **trước khi giao một task implement hoặc sửa-sau-review** (agy hoặc OrcaRouter), và
> trước khi gọi reviewer. Vai và luật gốc nằm ở mục **Làm việc theo vai** trong file hướng dẫn gốc
> của repo; file này là phần cơ chế (D-435, D-440). Agent implementer đọc `ANTIGRAVITY.md`, không
> đọc file này.

## 1. Chuẩn bị

- Implementer chạy trên **nhánh việc tạo từ `master`**, từ cây sạch, vì agy có thể ghi đè thay đổi
  chưa commit. Commit spec và plan đã duyệt trước; commit đó là `FIX_BASE`.
- Controller phải chạy Opus mới nhất, effort `high`. Sai model hoặc effort ⇒ dừng, nhắc owner
  (`/model opus` + `/effort high`).

## 2. Chọn implementer

1. **Thử OrcaRouter trước (D-440).** Gọi thử model free `deepseek/deepseek-v4.1-flash-free` (dự
   phòng `z-ai/glm-5.3-flash-free`). Trả lời được ⇒ OrcaRouter là implementer. Không được ⇒ agy.
2. **OrcaRouter** chỉ nhận một tin nhắn, không đọc repo, không chạy lệnh:
   - controller gửi brief + **toàn bộ** file cần sửa, nhận unified diff;
   - áp bằng `git apply --check --recount` (diff hỏng khung ⇒ thêm dòng `diff --git`; lệch thụt lề ⇒
     `--ignore-whitespace` rồi prettier);
   - controller tự chạy mọi cổng và đột biến; diff hoặc test hỏng ⇒ gửi lỗi lại cho OrcaRouter;
   - **không gửi** `.env*`, khoá, dữ liệu học sinh thật;
   - công cụ nằm trong repo (D-475): `npm run orca -- call | normalize | apply | split | merge`, MCP
     cấp project trong `.mcp.json`, lệnh `/lh-orca`. Cách đặt khoá ở máy mới, mã thoát và ranh
     giới an toàn: `scripts/orca/README.md`.
3. **agy** — dùng `bin/agy-delegate` của plugin `antigravity@antigravity-for-claude-code`
   (`~/.claude/plugins/cache/antigravity-for-claude-code/antigravity/<version>/bin/`).
   - `agy-doctor` phải báo `All checks passed`.
   - Luôn `--dir <repo-root> --yolo --digest --timeout <theo cỡ task>`, chạy nền. Model mặc định
     `-m "Gemini Hydrogen (Medium)"` (owner chốt 2026-12-08; agy bỏ số "4" khỏi tên từ 2026-12-19). Không dùng `--tier flash`: tier đó
     trỏ một model đã rời gói, agy thoát mã 14 `MODEL_UNAVAILABLE`. Chỉ dùng model có trong
     `agy models`.
   - Auto mode của Claude Code chặn `agy-delegate --yolo`. Owner cho phép bằng allow rule trong
     `.claude/settings.local.json` theo đường dẫn tuyệt đối của `agy-delegate`/`agy-trace` ⇒ gọi
     đúng đường dẫn đó, đưa brief vào bằng `- < brief.md`.
   - Brief trỏ tới file spec và plan, không chép nội dung. Ghi model, tier, conversation id vào
     ledger.
   - agy hết quota (exit 10) hoặc không hoàn thành ⇒ dừng, báo owner, không tự đổi implementer.

## 3. Luật cứng trong mọi brief

Brief **nêu tên skill chủ đề** mà task chạm tới (`database`, `rbac`, `auth`, `component-reuse` — bản
cho agent khác ở `.agents/skills/`); với OrcaRouter thì dán nội dung skill vào tin nhắn, vì nó không
đọc repo.

Brief đụng UI **liệt kê đường dẫn `<Name>.stories.tsx`** của mọi component `Modern*` liên quan và
dặn implementer đọc story trước khi dùng; thêm hoặc sửa prop/trạng thái của một `Modern*` ⇒ sửa
story trong cùng task (D-480).

`--yolo` tự duyệt mọi lệnh, nên brief phải dặn:

- không đọc hoặc in `.env*`;
- không chạy lệnh ghi DB (`db:migrate:deploy`, `db:push`, seed, script ghi DB) — `.env.local` trỏ
  tới database thật dùng chung;
- không merge, push, tag; không đụng `deploy/*`; không `npm run format`; không `next dev`.

Việc cần app chạy thật (`npm run test:layout`, Playwright, đọc dữ liệu thật) do controller làm. Luật
này là lời dặn, không phải cơ chế chặn ⇒ controller soát lại bằng `agy-trace`.

## 4. Kiểm kết quả — digest của implementer không phải chứng cứ

- `agy-trace --audit <conversationId>`, `git status`, `git diff FIX_BASE`.
- Tự chạy lại các cổng và **đột biến** cho từng test mới (test phải đỏ được).
- Thay đổi chỉ khác khoảng trắng / xuống dòng ở file ngoài phạm vi ⇒ hoàn tác.
- Cổng đỏ ⇒ gửi lỗi lại (`--conversation <id>`); controller không sửa tay.
- Controller tự chạy lại `npm run docs:check` trước khi mở PR (khi nhánh đụng route API, guard, `prisma/schema.prisma`, `scripts/docs/` hoặc `docs/product/`).

## 5. Review trước merge

Reviewer = một subagent độc lập, model `opus`, effort `high`, gọi sau khi cả nhánh qua cổng. Đầu
vào: `git diff master...HEAD` + spec + plan. Bốn vai:

- **Tech Lead/SA** — kiến trúc, nhất quán với Decision Log, bảo mật, hiệu năng, migration.
- **PM** — đúng phạm vi đã chốt (không thiếu, không thừa), rủi ro release/deploy.
- **BA** — quy tắc nghiệp vụ + tiêu chí chấp nhận cho từng vai student / teacher-owner / co-teacher
  ACCEPTED / admin, khách `?share=`, chế độ mô phỏng.
- **QA** — edge case, test theo hành vi đủ vai, đột biến chứng minh test đỏ được, cổng layout nếu
  đụng file chịu lực.

Mỗi finding ghi mức độ, `file:line`, kịch bản lỗi. Finding chặn ⇒ quay lại implementer. Tối đa
**3 vòng**; từ vòng 2 chỉ review `git diff FIX_BASE..HEAD`, gom theo nguyên nhân gốc, không báo lại
finding cũ. Hết vòng 3 chưa sạch ⇒ dừng, báo owner.
