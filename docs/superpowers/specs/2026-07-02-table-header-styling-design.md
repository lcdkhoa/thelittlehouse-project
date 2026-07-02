# Thiết kế Giao diện Table Header & Cells cho ModernTable

Tài liệu thiết kế giao diện (spec) điều chỉnh màu sắc Table Header theo chủ đề **Spark Amber Tint** và thiết lập màu nền cho Table Cells theo phong cách tối giản phẳng (Solid Paper Background).

---

## 1. Phối màu thiết kế

### Table Header (Amber Tint)

- **Light Mode:**
  - Nền (Background): `#FFF5EC` (tương đương với hệ màu `tokens.amber[50]`)
  - Chữ (Text): `#8A4214` (tương đương với hệ màu `tokens.amber[800]`)
- **Dark Mode:**
  - Nền (Background): `#2C2018` (Tông nâu hổ phách trầm ấm)
  - Chữ (Text): `#FFE7D2` (tương đương với hệ màu `tokens.amber[100]`)

### Table Cells & Container (Solid Paper)

- **Light Mode:**
  - Nền hàng (Row Background): `#FFFFFF` (tương đương với `neutral[0]`)
  - Viền dưới hàng (Border Bottom): `#E2E5F1` (tương đương với `neutral[200]`)
  - Nền khi di chuột (Hover Background): `#F5F6FF` (tương đương với `action.hover`)
- **Dark Mode:**
  - Nền hàng (Row Background): `#181A2E` (tương đương với `neutral[900]`)
  - Viền dưới hàng (Border Bottom): `#2C3052` (tương đương với `divider`)
  - Nền khi di chuột (Hover Background): `#1F213A` (tương đương with `action.hover`)

---

## 2. Kế hoạch triển khai mã nguồn

### Thay đổi cấu trúc Theme (`src/styles/color.ts` & `src/styles/theme.ts`)

- Thêm key `table` vào cấu trúc màu của `color.light` và `color.dark`.
- Sử dụng module augmentation để khai báo kiểu dữ liệu TypeScript cho `theme.palette.table`.

### Cập nhật Component (`src/components/ModernTable/index.tsx`)

- Điều chỉnh Style của `<TableContainer>` đặt nền thành `theme.palette.table.rowBg`.
- Điều chỉnh Style của `<TableCell>` trong `<TableHead>` đặt màu nền thành `theme.palette.table.headerBg` và màu chữ thành `theme.palette.table.headerText`.
- Đồng bộ style này cho cả 3 trạng thái của bảng trong component.
