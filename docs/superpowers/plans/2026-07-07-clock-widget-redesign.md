# Đồng hồ Glassmorphic (Clock Redesign Option B) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thay đổi giao diện đồng hồ hiển thị trên Header (HeadeClockWidget.tsx) theo Phương án B (Glassmorphism capsule, đèn báo trạng thái xanh lá nhấp nháy, hiển thị giây nhỏ/mờ và tự động ẩn giây trên mobile).

**Architecture:**

- Trích xuất và phân tách chuỗi thời gian `timeStr` ("HH:MM:SS") từ hook `useClockTick` thành phần giờ:phút (`HH:MM`) và giây (`:SS`).
- Thiết kế lại container thành viên thuốc (capsule) có bo góc lớn, màu nền trong suốt mờ ảo (glassmorphism) và đường viền mảnh.
- Thêm đèn báo trạng thái (Green active dot) nhấp nháy liên tục ở trước chuỗi giờ.
- Hộp chứa giây được áp dụng kiểu chữ nhỏ gọn, mờ hơn, và được thiết lập thuộc tính responsive `display` để tự động ẩn trên màn hình di động (`xs`).

**Tech Stack:** ReactJS, Next.js, Material UI (MUI).

## Global Constraints

- Không được làm ảnh hưởng đến các logic của hooks bên dưới (chỉ thay đổi phần hiển thị giao diện trong Widget).
- Sử dụng các token màu semantic của hệ thống (ví dụ: `divider`, `text.primary`, `text.secondary`, `success.main`) để tự động hỗ trợ Light/Dark mode.
- Viết test xác thực trước (TDD) để đảm bảo độ chính xác.

---

### Task 1: Viết test cho component HeadeClockWidget

**Files:**

- Create: `src/components/Header/components/HeadeClockWidget.test.tsx`

**Interfaces:**

- Consumes: `useClockTick` từ `@/hooks/useClockTick`
- Produces: Test suite kiểm thử hiển thị cấu trúc đồng hồ mới.

- [ ] **Step 1: Tạo tệp test mô phỏng hiển thị đồng hồ và cấu trúc phân tách giờ/giây**

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HeaderWeatherWidget from "./HeadeClockWidget";
import { useClockTick } from "@/hooks/useClockTick";

// Mock hook useClockTick
vi.mock("@/hooks/useClockTick", () => ({
  useClockTick: vi.fn(),
}));

describe("HeaderWeatherWidget Component", () => {
  it("renders hours, minutes, and seconds properly according to design B", () => {
    vi.mocked(useClockTick).mockReturnValue({
      timeStr: "13:05:09",
      dateStr: "Tue, 7 Jul 2026",
    });

    render(<HeaderWeatherWidget />);

    // Kiểm tra xem giờ/phút (13:05) có xuất hiện
    expect(screen.getByText("13:05")).toBeInTheDocument();

    // Kiểm tra xem giây (:09) có xuất hiện
    expect(screen.getByText(":09")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Chạy test để xác minh test bị fail**

Run: `npx vitest run src/components/Header/components/HeadeClockWidget.test.tsx`
Expected: FAIL vì file test mới viết chưa được đáp ứng trong component (chưa tách chuỗi hoặc component chưa import đúng cấu trúc).

- [ ] **Step 3: Commit cấu trúc test ban đầu**

```bash
git add src/components/Header/components/HeadeClockWidget.test.tsx
git commit -m "test: add component test for HeaderWeatherWidget (clock widget)"
```

---

### Task 2: Cập nhật component HeadeClockWidget theo thiết kế Glassmorphism

**Files:**

- Modify: `src/components/Header/components/HeadeClockWidget.tsx`

**Interfaces:**

- Consumes: Hook `useClockTick`
- Produces: Component `HeaderWeatherWidget` được thiết kế mới theo Option B.

- [ ] **Step 1: Sửa đổi component HeadeClockWidget.tsx**

Thay thế toàn bộ nội dung file [HeadeClockWidget.tsx](file:///d:/personal_repo/littlehouse-project/src/components/Header/components/HeadeClockWidget.tsx) bằng đoạn code sau:

```tsx
/**
 * HeaderWeatherWidget — compact weather + clock chip for the header.
 * Shown in the global header beside the logo; also used in the course player.
 */
"use client";

import { useClockTick } from "@/hooks/useClockTick";
import { Box, Typography } from "@mui/material";

export default function HeaderWeatherWidget() {
  const { timeStr } = useClockTick();

  // Tách timeStr (HH:MM:SS) thành giờ:phút và giây
  const timeParts = timeStr.split(":");
  const hoursAndMinutes = timeParts.length >= 2 ? `${timeParts[0]}:${timeParts[1]}` : timeStr;
  const seconds = timeParts.length === 3 ? `:${timeParts[2]}` : "";

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.8,
        px: 1.2,
        py: 0.5,
        cursor: "default",
        userSelect: "none",
        transition: "all 0.3s ease",
        borderRadius: "20px",
        border: "1px solid",
        borderColor: "divider",
        // Nền mờ Glassmorphism
        backgroundColor: (theme) =>
          `rgba(${(theme.vars || theme).palette.background.paperChannel} / 0.6)`,
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        boxShadow: "0 2px 8px rgba(0,0,0,0.04)",
        "&:hover": {
          borderColor: "primary.light",
          boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
        },
      }}
    >
      {/* Đèn báo trạng thái nhấp nháy màu xanh lá cây */}
      <Box
        sx={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          bgcolor: "success.main",
          animation: "pulse-dot 1.5s infinite ease-in-out",
          "@keyframes pulse-dot": {
            "0%": { opacity: 0.4, transform: "scale(0.8)" },
            "50%": { opacity: 1, transform: "scale(1.2)" },
            "100%": { opacity: 0.4, transform: "scale(0.8)" },
          },
        }}
      />

      {/* Hiển thị thời gian */}
      <Typography
        sx={{
          fontSize: "0.85rem",
          fontWeight: 700,
          fontVariantNumeric: "tabular-nums",
          color: "text.primary",
          lineHeight: 1,
          letterSpacing: "0.02em",
          display: "flex",
          alignItems: "baseline",
        }}
      >
        <span>{hoursAndMinutes}</span>
        {seconds && (
          <Box
            component="span"
            sx={{
              fontSize: "0.75rem",
              fontWeight: 500,
              color: "text.secondary",
              opacity: 0.8,
              ml: 0.1,
              // Tự động ẩn trên mobile (xs), hiển thị từ màn hình sm trở lên
              display: { xs: "none", sm: "inline" },
            }}
          >
            {seconds}
          </Box>
        )}
      </Typography>
    </Box>
  );
}
```

- [ ] **Step 2: Chạy test để xác minh test đã PASS**

Run: `npx vitest run src/components/Header/components/HeadeClockWidget.test.tsx`
Expected: PASS

- [ ] **Step 3: Chạy toàn bộ DOM unit tests**

Run: `npx vitest run --project dom`
Expected: Tất cả các bài test giao diện đều PASS.

- [ ] **Step 4: Commit sự thay đổi giao diện đồng hồ**

```bash
git add src/components/Header/components/HeadeClockWidget.tsx
git commit -m "feat: redesign clock widget with glassmorphism, pulse dot, and hidden seconds on mobile"
```
