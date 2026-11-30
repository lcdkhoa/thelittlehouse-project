---
description: Giao một task code cho OrcaRouter (Senior Dev), áp diff, chạy cổng và review — controller không tự viết code.
---

Bạn là **controller** (D-435/D-440). Nhiệm vụ: $ARGUMENTS

Luật gốc ở `CLAUDE.md` (mục Roles) và `docs/agent-handbook/CONTROLLER.md`. Đọc CONTROLLER.md trước.
File này chỉ là trình tự. Công cụ và cách đặt khoá: `scripts/orca/README.md`.

1. **Chuẩn bị.** Đặc tả còn mơ hồ ⇒ hỏi owner trước. Nạp skill chủ đề của vùng code (`database`,
   `rbac`, `auth`, `component-reuse`, `legal-compliance`). Làm trên nhánh việc tạo từ `master`, cây
   sạch. Ghi commit hiện tại là `FIX_BASE`.
2. **Kiểm model.** Gọi `orcarouter_model_card` (MCP từ `.mcp.json`) cho mỗi model trong
   `ORCA_MODELS`. Model nào `is_deprecated` hoặc `is_delisted` thì bỏ. Không gọi được OrcaRouter ⇒
   chuyển sang agy theo CONTROLLER.md §2.
3. **Brief.** Viết bằng Write vào scratchpad, đừng dùng heredoc. Brief gồm:
   - mục tiêu, file cần sửa, tiêu chí nghiệm thu;
   - **nội dung** các skill chủ đề liên quan (OrcaRouter không đọc được repo);
   - yêu cầu test theo CLAUDE.md §Testing.

   Không đưa `.env*`, khoá, dữ liệu học sinh thật vào brief.

4. **Gọi.** Chạy `npm run orca -- call <brief> <out> <file...>`, với file là đường dẫn tương đối
   gốc repo. Mã thoát `5` ⇒ tăng `ORCA_MAX_TOKENS`. Mã `6` ⇒ gọi lại kèm "MUST output diffs". HTTP
   429 kéo dài ⇒ chuyển sang agy. Gọi tuần tự, vì gói free có hạn mức theo thời gian.
5. **Áp (máy làm, không sửa tay).** Chạy `npm run orca -- normalize`. Nếu nó báo `bỏ N dòng văn xuôi`
   với N > 0, đọc bằng mắt các dòng bị bỏ trước khi đi tiếp: với câu trả lời thật, N luôn bằng 0. Sau đó
   `git apply --check --recount`, rồi `git apply --recount`. Nếu `git apply` từ chối ⇒
   `npm run orca -- apply <diff> --check`, sau đó bỏ `--check` (thêm `--trim` nếu cần). Cuối cùng
   chạy `npx prettier --write` trên đúng các file đã đổi. Diff vẫn không áp được ⇒ gửi lỗi lại
   cho OrcaRouter.
6. **Kiểm (digest của implementer không phải chứng cứ).**
   - `git status`, `git diff FIX_BASE`: đúng phạm vi, không đụng file cấm.
   - Tự chạy `npm run lint`, `npm run typecheck`, vitest liên quan, và `npm run test:i18n` nếu
     chạm i18n.
   - **Đột biến** từng test mới: test phải đỏ được.
   - Cổng đỏ ⇒ gửi output lỗi lại cho OrcaRouter, lặp từ bước 4.
7. **Review và ghi nhận.** Review theo CONTROLLER.md §5 (một subagent `opus`/`high`, bốn vai, tối đa
   3 vòng). Commit theo CLAUDE.md (tác giả `lcdkhoa`, không có `Co-Authored-By`). Ghi Decision Log
   nếu có quyết định. Báo owner ngắn gọn: thay đổi, bằng chứng của các cổng, điểm còn mở.
