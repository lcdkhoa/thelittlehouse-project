# Role Switching (Học sinh ↔ Giáo viên) Design Spec

## Summary

Cho phép người dùng chuyển đổi vai trò linh hoạt giữa **Học sinh (`student`)** và **Giáo viên (`teacher`)** nhằm giải quyết sự cố chọn nhầm vai trò lúc đăng ký (đặc biệt khi đăng ký qua OAuth / Social Auth - D-326).

Đảm bảo an toàn dữ liệu 100%, tích hợp cơ chế bảo vệ **Friction-based UX** (Xác nhận 2 bước + Đếm ngược 10s đối với Giáo viên đã có bài giảng/lớp học), và tái sử dụng toàn bộ các shared component có sẵn (`ModernDialog`, `ModernButton`, `ModernAlert`).

---

## 1. UX/UI Requirements

### 1.1 Vị trí truy cập (Trigger Points)

1. **Header Avatar Dropdown (`HeaderAuth`):**
   - Thêm một item chuyển vai trò trực tiếp trong Menu Avatar góc phải.
   - Nút động: `"Chuyển sang Giáo viên"` (nếu đang là Student) hoặc `"Chuyển sang Học sinh"` (nếu đang là Teacher).
   - **Khóa tài khoản Admin:** Ẩn hoàn toàn với tài khoản `role === "admin"` (D-326).

2. **Trang Cài đặt tài khoản (`ProfileSection` tại `/account`):**
   - Bên cạnh Badge hiển thị vai trò hiện tại, bổ sung nút `"Thay đổi vai trò"`.

### 1.2 Luồng chuyển đổi (Flows)

#### A. Chiều: Học sinh ➔ Giáo viên (`student` → `teacher`)

- **Độ ma sát (Friction):** 0-friction (1-step confirmation dialog).
- **Hành vi:**
  1. Người dùng bấm `"Chuyển sang Giáo viên"`.
  2. Mở `ModernDialog` xác nhận 1 bước:
     - Tiêu đề: _"Chuyển sang giao diện Giáo viên"_
     - Nội dung: _"Bạn sẽ được mở quyền tạo khóa học, bài giảng và quản lý lớp học."_
  3. Bấm `"Xác nhận chuyển"` ➔ Gửi API ➔ Refresh Session ➔ Chuyển hướng tới `/teach`.

#### B. Chiều: Giáo viên ➔ Học sinh (`teacher` → `student`)

- **Trường hợp B1: Giáo viên CHƯA có khóa học/lớp học nào (`createdCoursesCount === 0`)**
  - Thực hiện xác nhận 1 bước như trên (không đếm ngược).

- **Trường hợp B2: Giáo viên ĐÃ CÓ khóa học/lớp học (`createdCoursesCount > 0` hoặc `classesCount > 0`)**
  - **Bước 1 (Cảnh báo thông tin):**
    - Mở `ModernDialog` bước 1:
      - Tiêu đề: _"Cảnh báo: Tạm ẩn giao diện giảng dạy"_
      - Nội dung: _"Tài khoản của bạn hiện đang quản lý **X khóa học** và **Y lớp học**. Khi chuyển sang giao diện Học sinh, khu vực `/teach` sẽ tạm ẩn. Toàn bộ khóa học và dữ liệu học sinh của bạn vẫn được giữ an toàn 100%."_
      - Nút hành động: `[ Hủy ]` | `[ Tiếp tục xác nhận ]`
  - **Bước 2 (Xác nhận an toàn + Đếm ngược 10s):**
    - Chuyển sang màn hình xác nhận bước 2:
      - Cảnh báo: _"Vui lòng chờ 10 giây để đảm bảo bạn không vô tình bấm nhầm."_
      - Nút xác nhận `ModernButton` ở trạng thái đếm ngược: `[ Tôi đã hiểu (10s...9s...) ]` (Vô hiệu hóa cho tới khi đếm về 0).
      - Sau khi hết 10 giây, nút đổi thành `[ Tôi đã hiểu, chuyển ngay ]` và cho phép click.
  - Sau khi xác nhận ➔ Gửi API ➔ Refresh Session ➔ Chuyển hướng tới `/courses`.

---

## 2. Technical Architecture & Component Reuse

### 2.1 Reused Components (Tuân thủ triệt để AGENTS.md)

- **`ModernDialog`** (`src/components/ModernDialog/index.tsx`): Dùng cho Modal xác nhận.
- **`ModernButton`** (`src/components/Buttons/ModernButton.tsx`): Dùng cho nút bấm đếm ngược 10s.
- **`ModernAlert`** (`src/components/ModernAlert/index.tsx`): Dùng hiển thị thông báo cảnh báo bên trong Modal.
- **`ModernChip`** (`src/components/ModernChip/index.tsx`): Dùng hiển thị vai trò hiện tại.
- **Backend API:** `POST /api/account/role` (Đã có sẵn, nhận `{ role: "teacher" | "student" }`).
- **Auth Context:** `useAuth().refetchSession` (Đã có sẵn để làm tươi session atom trên client).

### 2.2 Endpoint API bổ sung (Check thống kê)

- Để hiển thị chính xác số khóa học/lớp học của giáo viên trong Modal cảnh báo, bổ sung nhẹ handler GET hoặc endpoint phụ `/api/account/role-stats` (trả về `{ createdCoursesCount, classesCount }` của user hiện tại).

---

## 3. Verification & Testing Plan

1. **Unit & Integration Tests (TDD Red-First):**
   - Viết test cho `RoleSwitchModal` (Test 1-step confirm cho student → teacher, test 2-step confirm + 10s timer cho teacher → student có bài giảng).
   - Viết test cho API `/api/account/role-stats` (Trả về đúng số lượng khóa học/lớp học của user).
   - Viết test kiểm tra `HeaderAuth` hiển thị đúng menu item theo vai trò và ẩn với `admin`.
2. **Coverage Threshold:** Đảm bảo coverage trên phần code mới đạt >= 70% theo quy định tại AGENTS.md.
