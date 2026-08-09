"use client";

// ─── Áp độ đậm hoa văn nền lên tài liệu (D-360) ───────────────────────────────
// `--lh-page-pattern` / `--lh-page-pattern-size` đến từ BỘ GIAO DIỆN nên chúng
// nằm trong theme MUI (`:root` của `MuiCssBaseline`). Độ đậm thì đến từ NGƯỜI
// DÙNG, không phải từ bộ giao diện — nhét nó vào theme sẽ bắt dựng lại cả theme
// mỗi lần bấm một nút chỉ đổi đúng một con số.
//
// Lần sơn đầu tiên đã đúng vì root layout in thẳng biến này lên `<html>` (không
// chớp). Component này chỉ lo phần "đổi tại chỗ": người dùng bấm Nền phẳng /
// Nhạt / Rõ thì thấy ngay, không phải tải lại trang.
import { useEffect } from "react";
import { PATTERN_INTENSITY } from "@/styles/page-pattern";
import { useThemePreference } from "./ThemePreferenceContext";

export const PAGE_PATTERN_OPACITY_VAR = "--lh-page-pattern-opacity";

export default function PagePatternVars() {
  const { patternIntensity } = useThemePreference();

  useEffect(() => {
    document.documentElement.style.setProperty(
      PAGE_PATTERN_OPACITY_VAR,
      PATTERN_INTENSITY[patternIntensity],
    );
  }, [patternIntensity]);

  return null;
}
