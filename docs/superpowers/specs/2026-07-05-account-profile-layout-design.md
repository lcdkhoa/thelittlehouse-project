# Thiết kế Giao diện Hồ sơ Cá nhân (Bố cục B - Banner Ngang)

Đề xuất cải tiến trang `/account` (Hồ sơ cá nhân) bằng cách chèn thêm các badge vai trò (Role), gói dịch vụ (Tier), trạng thái xác minh email và ngày tham gia lấy từ API; đồng thời tinh chỉnh lại giao diện của thẻ Hồ sơ cá nhân cho gọn gàng và trực quan hơn theo Phương án B (Tách thẻ truyền thống + Banner ngang).

## Cải tiến Đề xuất

### 1. Dữ liệu từ API hiển thị thêm trên Frontend
*   **Vai trò (Role):** `admin` (Quản trị viên), `teacher` (Giáo viên), `student` (Học sinh) - hiển thị dưới dạng Chip/Badge.
*   **Gói dịch vụ (Tier):** `free`, `premium`, `ultra` - hiển thị dưới dạng Chip/Badge (màu vàng Rơm đặc trưng cho Premium/Ultra).
*   **Trạng thái Email (emailVerified):** hiển thị trạng thái đã xác minh (Leaf/Success) hoặc chưa xác minh.
*   **Ngày tham gia (Joined Date):** Hiển thị ngày đăng ký tài khoản lấy từ trường `createdAt` của User.

Để thực hiện điều này, chúng ta sẽ mở rộng interface `AuthUser` trong [AuthContext.tsx](file:///d:/personal_repo/littlehouse-project/src/contexts/AuthContext.tsx) để truyền thêm `tier`, `tierExpiresAt` và `createdAt` từ session của Better Auth sang cho Client-side.

### 2. Thiết kế Giao diện (Phương án B)
*   **Header Banner trong thẻ Hồ sơ cá nhân:**
    *   Tách phần Avatar ra thành một Banner ngang có màu nền Linen nhạt (`#FAF7F2` ở Light mode, Đêm rừng ở Dark mode).
    *   Chứa ảnh đại diện (hoặc chữ cái đầu), họ tên và hàng ngang các Badge thông tin tài khoản (Role, Tier, Email Verified, Joined Date).
    *   Nút "Tải lên" (Upload) được tinh chỉnh nhỏ gọn, đặt cạnh ảnh đại diện.
*   **Lưới nhập liệu thông tin cá nhân:**
    *   Bên dưới phần banner, hiển thị lưới gồm 6 trường nhập liệu (Họ và tên, Username, Email, Số điện thoại, Ngày sinh, Giới tính).
    *   Tinh chỉnh khoảng cách (spacing), căn lề và padding giúp thẻ gọn gàng hơn.
*   **Giữ cấu trúc tách biệt của các thẻ khác:**
    *   Thẻ **Giao diện** và **Đổi mật khẩu** vẫn được giữ nguyên dạng các Card (Paper) độc lập nằm bên dưới như hiện tại để giữ độ phân tách chức năng tốt.

---

## Chi tiết Thay đổi Mã nguồn

### 1. Thành phần `AuthContext`
Thêm các thuộc tính mới vào kiểu dữ liệu `AuthUser` để đồng bộ thông tin:
*   `tier?: string`
*   `tierExpiresAt?: string`
*   `createdAt?: string`
*   `emailVerified?: boolean`

Sửa đổi hàm `normaliseRole` và ánh xạ `sessionUser` để chuyển các thuộc tính này vào Client context.

### 2. Thành phần `ProfileSection.tsx`
*   Thêm hiển thị phần Header Banner chứa avatar, tên, các badge trạng thái:
    *   **Badge Vai trò (Role Badge):**
        *   `admin`: Màu Đỏ Son (Sử dụng `secondary.main` hoặc màu custom `#B93E22`).
        *   `teacher`: Màu Xanh Thông (`primary.main` `#1F5C43`).
        *   `student`: Màu xám trung tính (`text.secondary`).
    *   **Badge Gói thuê bao (Tier Badge):**
        *   `ultra` / `premium`: Sử dụng màu Vàng Rơm (`#C99339` hoặc màu warning).
        *   `free`: Sử dụng chip nhỏ gọn màu nhạt.
    *   **Trạng thái Xác minh Email:**
        *   Đã xác minh: Màu xanh lá `success` (Leaf).
    *   **Ngày tham gia:**
        *   Hiển thị icon lịch + nhãn dạng văn bản nhỏ bên cạnh các badge.
*   Tái cấu trúc giao diện CSS của card bằng `@mui/material` components (`Stack`, `Box`, `Chip`, `Avatar`).

---

## Kế hoạch Xác minh & Kiểm thử
1.  **Kiểm tra Build và Kiểu dữ liệu:** Chạy `npm run lint` để đảm bảo không lỗi kiểu hoặc biên dịch.
2.  **Kiểm tra Giao diện trên trình duyệt:**
    *   Xác minh các badge hiển thị chính xác tương ứng với vai trò, gói dịch vụ của tài khoản đang đăng nhập.
    *   Xác minh hiển thị đúng định dạng ngày tham gia (Joined Date) và trạng thái xác thực email.
    *   Đảm bảo hỗ trợ hiển thị tốt trên cả Light mode và Dark mode (nhờ sử dụng các biến semantic của MUI/Lumen).
