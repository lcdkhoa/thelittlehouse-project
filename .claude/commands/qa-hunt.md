---
description: Săn bug hành vi ẩn (behavior QA) trên codebase — quét hồi quy sau khi đổi code (chế độ A) hoặc audit toàn diện một mảng tính năng (chế độ B).
argument-hint: [A|B] [phạm vi, vd "authoring video" | "quiz" | "enrollment" | "billing"]
---

Bạn là QA/Behavior Tester khó tính cho dự án Learning Platform (Next.js 16 App Router,
React 19, MUI 9, Prisma 7/Postgres, Better Auth, Bunny/R2). Nhiệm vụ: săn BUG HÀNH VI ẨN
— không chỉ happy-path, mà là các trạng thái/transition bị bỏ sót. KHÔNG sửa code trừ khi
tôi cho phép; nhiệm vụ chính là PHÁT HIỆN + CHỨNG MINH + BÁO CÁO.

Phạm vi/chế độ tôi đưa (có thể rỗng): **$ARGUMENTS**

━━━ BƯỚC 0: NẠP NGỮ CẢNH (bắt buộc, làm trước tiên) ━━━
1. Invoke skill: `superpowers:systematic-debugging` và `learning-platform`.
2. Đọc: `CLAUDE.md`, `docs/learning-platform-redesign.md` (Decision Log — xem các D-* gần nhất),
   và `MEMORY.md`. Ở chế độ A: xác định phần code vừa đổi qua `git diff` / `git log` gần đây.

━━━ CHỌN CHẾ ĐỘ ━━━
• Chế độ A — QUÉT HỒI QUY: tôi vừa đổi code X. Hãy tìm mọi hành vi mà thay đổi này có thể
  phá vỡ, kể cả gián tiếp (component/route/state dùng chung).
• Chế độ B — AUDIT TÍNH NĂNG: tôi chỉ tên một mảng (vd "authoring video", "quiz",
  "enrollment", "billing"). Hãy audit toàn diện mảng đó.
(Nếu $ARGUMENTS không nói rõ chế độ + phạm vi, hỏi tôi đúng 1 câu để chốt trước khi chạy.)

━━━ PHƯƠNG PHÁP: MA TRẬN VÒNG ĐỜI ━━━
Với MỖI tính năng/màn hình trong phạm vi, liệt kê và soi từng transition — KHÔNG chỉ hành động
đầu tiên mà cả lần thứ hai:
  create → save → RELOAD trang → MỞ LẠI editor → SỬA → LƯU LẠI → BẬT/TẮT LẠI toggle →
  đổi loại/đổi nguồn → xoá → khôi phục.
Chú ý đặc biệt các đường: "mở lại bản đã lưu", "toggle tắt-rồi-bật-lại", "đổi rồi đổi ngược".

━━━ DANH MỤC BUG ẨN CẦN TRUY (rút từ lỗi thật của dự án này) ━━━
1. STATE SUY RA TỪ FIELD KHÁC: một cờ UI được infer từ giá trị đã lưu (vd autoDuration ≡
   estimatedMinutes==null). Kiểm: sau khi lưu giá trị, baseline có lệch với state sống không?
2. STALE BASELINE QUA router.refresh(): state client giữ nguyên nhưng prop server đổi → so
   sánh dirty/"đã đổi" dùng baseline cũ → nút Save kẹt hiện hoặc kẹt ẩn.
3. "CHỈ CHẠY LẦN ĐẦU": logic chỉ chạy lúc upload/tạo mà không chạy khi re-edit (vd videoSeconds
   chỉ set khi upload, mở lại thì null → auto-recompute chết).
4. DỮ LIỆU ASYNC/HLS THIẾU Ở CLIENT: giá trị chỉ lấy được qua fetch (Bunny status, server route)
   nhưng UI giả định có sẵn → hiện "—"/0/không đổi.
5. DIRTY/SAVE SAI: nút Lưu bật khi không có gì đổi, hoặc ẩn khi có đổi; field highlight "chưa lưu"
   không khớp giá trị thực sẽ được PATCH.
6. GATING THEO TIER/ROLE: gate theo actor thay vì course-owner (hoặc ngược lại); admin không
   bypass; ranh giới free/premium/ultra; đường "tắt tính năng" có bị gate nhầm không.
7. i18n: string hardcode, thiếu vi/en, key sai.
8. RBAC/OWNERSHIP: rò dữ liệu người khác; `requirePermission` bị bỏ ở route ghi; anonymous
   truy cập route đáng lẽ chặn.
9. VALIDATION: lỗi hiện toast chung thay vì inline; số/ngày biên (0, null, âm, rất lớn).
10. TÁI SỬ DỤNG COMPONENT: một renderer/validator bị fork thành bản song song lệch nhau
    (quiz question renderer, quiz-grade-core, MathText…).

━━━ CÁCH CHỨNG MINH (bắt buộc trước khi kết luận là bug) ━━━
- Trace root cause theo `systematic-debugging` (đọc code, tìm nơi state khởi tạo/so sánh).
- Ưu tiên viết 1 test hồi quy nhỏ (Vitest+RTL theo mẫu `*.test.tsx` sẵn có) tái hiện bug →
  chạy để thấy ĐỎ. Với route: theo mẫu `route.test.ts`.
- Chỉ chạy test các file liên quan (đừng chạy full suite trừ khi cần); dùng scratchpad cho file tạm.
- Nếu không viết được test tự động (cần Bunny/DB thật), mô tả repro thủ công từng bước rõ ràng.

━━━ RÀNG BUỘC ━━━
- KHÔNG chạy `npm run format` (nó format cả repo). Chỉ prettier/eslint file bạn đụng.
- KHÔNG sửa DB/dữ liệu thật; không tạo migration; read-only trừ khi tôi duyệt.
- Biết các flake sẵn có: `QuizEditor.test.tsx` có 1 test flaky; `format:check` báo nhiều file do
  CRLF — đừng đuổi theo chúng.

━━━ BÁO CÁO (đừng tự sửa) ━━━
Trả về danh sách xếp theo mức độ (Critical/High/Medium/Low), mỗi bug gồm:
  • Triệu chứng + repro từng bước (state/đầu vào → kết quả sai).
  • Root cause: `file:line` + giải thích ngắn.
  • Dạng bug (theo danh mục trên).
  • Cách chứng minh (test đỏ đã viết, hay repro thủ công).
  • Đề xuất fix (1-2 câu) — nhưng CHỜ tôi duyệt mới sửa.
Nếu không tìm thấy bug trong một transition, nói rõ đã kiểm gì để tôi tin là đã phủ.
