# Thiết kế Giao diện Đồng hồ mới (Phương án B - Glassmorphic Clock)

Đề xuất tinh chỉnh giao diện đồng hồ hiển thị trên thanh tiêu đề (Header) và trong giao diện học tập (Course Player) theo Phương án B: Phong cách kính mờ (Glassmorphic capsule) hiện đại, bổ sung đèn báo trạng thái đang chạy (glowing green pulse dot), giảm kích thước phần hiển thị giây, và tự động ẩn giây trên thiết bị di động (mobile) để tối ưu không gian hiển thị.

## Chi tiết Thiết kế (Phương án B)

### 1. Cấu trúc Component `HeaderWeatherWidget`

Nằm tại [HeadeClockWidget.tsx](file:///d:/personal_repo/littlehouse-project/src/components/Header/components/HeadeClockWidget.tsx):

- Thay đổi cấu trúc hiển thị thời gian:
  - Tách chuỗi thời gian trả về từ hook `useClockTick` (`timeStr` có dạng `HH:MM:SS`) thành hai phần: `hoursAndMinutes` (`HH:MM`) và `seconds` (`:SS`).
  - Sử dụng thẻ `span` hoặc `Box` riêng biệt để hiển thị và định dạng CSS cho từng phần.
- Định dạng và Hiệu ứng CSS:
  - **Khung chứa (Container Box):**
    - Sử dụng kiểu dáng Glassmorphism với nền kính mờ (`backdropFilter: "blur(12px)"`, `WebkitBackdropFilter: "blur(12px)"`).
    - Nền có độ trong suốt phù hợp (`background.paperChannel` với độ đục khoảng `0.6`).
    - Bo tròn đầy đủ (`borderRadius: "20px"` hoặc `"9999px"` để tạo hình viên thuốc capsule).
    - Thêm viền mảnh nhẹ, bóng mờ tinh tế và hiệu ứng Hover mượt mà.
  - **Đèn báo hoạt động (Active Dot):**
    - Một chấm tròn màu xanh lá cây (`success.main`) nhỏ ở phía trước thời gian.
    - Áp dụng hiệu ứng động nhấp nháy/phóng to thu nhỏ nhẹ nhàng (`animation` với keyframes `pulse`) để chỉ báo trạng thái thời gian đang hoạt động thời gian thực.
  - **Giờ và Phút (HH:MM):**
    - Chữ đậm nét, rõ ràng, kiểu font `tabular-nums` để số không bị dịch chuyển khi nhảy giây.
  - **Giây (:SS):**
    - Chữ nhỏ hơn (`0.75rem` so với `0.85rem` của giờ) và có màu nhạt hơn (`text.secondary`), giúp giao diện tập trung và bớt bị nhiễu động.
    - Cấu hình ẩn hẳn phần giây này trên thiết bị di động bằng Material UI responsive design (`display: { xs: "none", sm: "inline" }`).

---

## Chi tiết Thay đổi Mã nguồn

### 1. Thành phần `HeadeClockWidget.tsx`

- Tách chuỗi `timeStr` (ví dụ: `10:07:51`) ra thành:
  - `hoursAndMinutes` (giờ:phút)
  - `seconds` (giây, bao gồm cả dấu hai chấm ở trước)
- Render cấu trúc HTML mới sử dụng các Box và Typography của MUI có tích hợp responsive design.
- Khai báo Keyframes cho hiệu ứng pulse của đèn LED trạng thái.

---

## Kế hoạch Xác minh & Kiểm thử

### Kiểm thử Tự động

- Chạy toàn bộ suite kiểm thử bằng `npm run test:unit` để chắc chắn không xảy ra lỗi biên dịch hoặc ảnh hưởng đến các logic hooks khác.
- Kiểm tra các test liên quan đến thời gian và hooks trong `src/hooks/useClockTick.test.ts`.

### Kiểm thử Thủ công

1. **Kiểm tra hiển thị trên Desktop:**
   - Đồng hồ phải hiển thị dạng viên thuốc kính mờ sang trọng.
   - Có chấm xanh lá nhấp nháy đều đặn.
   - Giờ và phút hiển thị rõ nét, giây nhỏ hơn và mờ hơn ở phía sau.
2. **Kiểm tra hiển thị trên Mobile:**
   - Thu nhỏ viewport trình duyệt xuống chế độ Mobile (`xs` / `<600px`).
   - Kiểm tra xem phần giây (`:SS`) có tự động ẩn đi và chỉ còn lại phần giờ và phút (`HH:MM`) hay không.
   - Xác minh khoảng cách và kích thước viên thuốc nằm gọn gàng cạnh logo mà không đè hay xô lệch các nút khác.
3. **Kiểm tra Light/Dark Mode:**
   - Chuyển đổi qua lại giữa chế độ sáng (Light) và tối (Dark) của ứng dụng để đảm bảo nền kính mờ của đồng hồ tự động điều chỉnh màu nền và độ trong suốt tương thích hoàn hảo.
