# 0. Tổng quan — Blueprint kỹ thuật Littlehouse

> Bộ tài liệu này là "bản thiết kế" (blueprint) của hệ thống Littlehouse: một **LMS cho giáo viên kiểu Moodle** (lớp học, sổ điểm, ngân hàng câu hỏi) khoác **lớp giao diện người học kiểu Coursera**, bán theo mô hình SaaS cho từng giáo viên. Mục đích: giúp chủ dự án (không chuyên sâu kỹ thuật) hiểu rõ hệ thống của chính mình, tham chiếu khi cần, và có đủ kiến thức để tự thiết kế một hệ thống tương tự trong tương lai.

## Cách dùng bộ tài liệu này

Mỗi chủ đề có **2 file song song, cùng nội dung cốt lõi nhưng khác định dạng**:

- **`.html`** — dành cho người đọc là con người, đặc biệt người không rành kỹ thuật. Trình bày đẹp, có sơ đồ Mermaid, ví dụ đời thường (analogy), hộp cảnh báo/best-practice, FAQ. Mở trực tiếp bằng trình duyệt (double-click file, hoặc `npx serve docs/html` để có link cục bộ nếu muốn liên kết `.md` bấm được).
- **`.md`** — dành cho Claude Code (AI agent) trong các phiên làm việc tương lai. Cô đọng, có tham chiếu chính xác `file:dòng`, cấu trúc thống nhất để tra cứu nhanh khi cần sửa code liên quan.

Cả hai đều được viết **sau khi đọc trực tiếp code hiện tại** (không suy đoán), và có đối chiếu với các docs kỹ thuật gốc trong `docs/*.md` và `docs/superpowers/`. Khi phát hiện doc gốc đã lệch so với code, các file này ghi chú rõ — coi code luôn là sự thật cuối cùng.

## Kiến trúc tổng quan

```mermaid
flowchart TB
    subgraph Client["Trình duyệt (Next.js App Router, React 19, MUI 9)"]
        UI[Course Player / Teach Studio / Admin]
    end

    subgraph Server["Next.js Server (Vercel)"]
        API[API Routes /api/**]
        RBAC[requirePermission — RBAC]
        ENT[Entitlements — gói cước]
        AUTH[Better Auth]
    end

    subgraph Data["Lưu trữ dữ liệu"]
        DB[(PostgreSQL — schema `littlehouse`\nmetadata: User, Course, Order, ...)]
        R2[(Cloudflare R2\nnội dung bài học — Tiptap JSON)]
    end

    subgraph Payment["Thanh toán"]
        VIETQR[VietQR + admin duyệt tay\n— luồng LIVE]
        GATEWAY[MoMo / VNPay\n— đã code, đang ẩn]
    end

    UI -->|gọi API| API
    API --> AUTH
    API --> RBAC
    API --> ENT
    RBAC --> DB
    ENT --> DB
    API -->|đọc/ghi metadata| DB
    API -->|đọc/ghi nội dung bài học| R2
    UI -->|nâng cấp gói| VIETQR
    UI -.code sẵn sàng, chờ giấy phép.-> GATEWAY
    VIETQR --> DB
    GATEWAY --> DB
```

Ba trụ cột kỹ thuật xuyên suốt toàn bộ hệ thống, được nhắc lại ở hầu hết các chủ đề:

1. **Tách dữ liệu metadata (Postgres) khỏi nội dung lớn (R2)** — xem [01](01-co-so-du-lieu.md) và [05](05-block-editor.md).
2. **Một chokepoint phân quyền duy nhất (`requirePermission`)** — xem [03](03-phan-quyen-rbac.md).
3. **Role (được làm gì) tách biệt Tier (mở khoá tính năng gì)** — xem [02](02-xac-thuc.md) và [06](06-goi-cuoc-va-tinh-nang.md).

## Mục lục

| #                                 | Chủ đề                                   | Tóm tắt                                                                                                                                    |
| --------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| [01](01-co-so-du-lieu.md)         | Cơ sở dữ liệu & Prisma                   | PostgreSQL (Supabase) dùng chung với app khác qua schema riêng `littlehouse`; Prisma 7 driver adapter; quy trình migration.                |
| [02](02-xac-thuc.md)              | Xác thực (Authentication)                | Better Auth: đăng ký/đăng nhập, xác thực email bắt buộc, session, giới hạn thiết bị.                                                       |
| [03](03-phan-quyen-rbac.md)       | Phân quyền (RBAC)                        | `requirePermission` là chokepoint duy nhất cho mọi route ghi dữ liệu: role capability + ownership + admin bypass.                          |
| [04](04-ghi-danh-hoc.md)          | Ghi danh học (Enrollment)                | Khoá học công khai vs mời riêng, module gating (mật khẩu/lịch), giới hạn học viên theo tier giáo viên.                                     |
| [05](05-block-editor.md)          | Trình soạn thảo nội dung (Block Editor)  | Nội dung bài học là Tiptap/ProseMirror JSON lưu ở Cloudflare R2, không lưu trong Postgres.                                                 |
| [06](06-goi-cuoc-va-tinh-nang.md) | Gói cước & quản lý tính năng             | Registry tính năng kiểu hoá (`FEATURE_REGISTRY`), resolver thuần, accessor server, gate client.                                            |
| [07](07-thanh-toan-thu-cong.md)   | Thanh toán thủ công (VietQR)             | Luồng **đang sống**: QR tự render + admin xác nhận tay — chọn vì chưa cần giấy phép cổng thanh toán.                                       |
| [08](08-thanh-toan-tu-dong.md)    | Thanh toán tự động qua cổng (MoMo/VNPay) | Đã code xong (checkout ký số + IPN xác minh chữ ký + proration) nhưng đang ẩn UI chờ đăng ký doanh nghiệp.                                 |
| [09](09-chung-chi.md)             | Chứng chỉ hoàn thành (Certificates)      | Cấp cert có thương hiệu + QR xác thực khi hoàn thành 100%; gate theo tier Ultra của chủ khoá; mẫu dựng sẵn + tự tải lên; thu hồi do admin. |

## Nguyên tắc khi cập nhật bộ tài liệu này

- Đây là tài liệu **sống** — khi một luồng/logic quan trọng trong các chủ đề trên thay đổi, cập nhật file `.md` và `.html` tương ứng trong cùng một lần thay đổi code, không để lệch.
- Không suy đoán khi viết — luôn đọc code thật trước, dẫn `file:dòng` cụ thể.
- Giữ giọng văn nhất quán: `.md` súc tích cho AI, `.html` diễn giải dễ hiểu cho người không chuyên.
- File CSS dùng chung: `docs/html/assets/style.css` (đồng bộ màu sắc với design system "Lumen" của sản phẩm — `src/styles/color.ts`).

## Tài liệu kỹ thuật gốc (tham khảo sâu hơn)

Bộ blueprint này là lớp tóm tắt/diễn giải; các docs kỹ thuật chi tiết hơn (spec, plan, decision log) vẫn nằm ở:

- `docs/learning-platform-redesign.md` — tầm nhìn, kiến trúc, **Decision Log** đầy đủ.
- `docs/auth.md`, `docs/enrollment.md`, `docs/BLOCK_EDITOR.md`, `docs/editor-rich-content.md`.
- `docs/superpowers/specs/` và `docs/superpowers/plans/` — spec/plan theo từng epic (payment, feature-gating, v.v.).
- `CLAUDE.md` — hướng dẫn vận hành cho Claude Code, luôn là nguồn tham chiếu đầu tiên khi bắt đầu một phiên làm việc mới.
