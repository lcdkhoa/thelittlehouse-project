"use client";

import { Box } from "@mui/material";
import type { ReactNode } from "react";
import ModernPageHeader from "@/components/ModernPageHeader";
import { CHROME } from "@/styles/chrome";
import { tokens } from "@/styles/color";

// ─── ModernAppPage — khung trang chung (khung làm việc v2) ───────────────────
// Một khung cho mọi trang: `list` (đọc/quản lý), `form` (nhập liệu) và
// `workbench` (bề mặt tự quản chiều cao, KHÔNG vẽ đầu trang).

export interface ModernAppPageProps {
  variant?: "list" | "form" | "workbench";
  title?: string;
  description?: string;
  count?: number | string;
  /** Chip/badge ngay sau tiêu đề, trong cùng `h1` (vd. "Bản nháp"). */
  titleAdornment?: ReactNode;
  /** Dòng meta dưới khối tiêu đề (ngày, người phụ trách, trạng thái…). */
  meta?: ReactNode;
  /** Cắt tiêu đề còn N dòng; chuỗi đầy đủ vẫn nằm trong `title`. */
  titleMaxLines?: number;
  actions?: ReactNode;
  toolbar?: ReactNode;
  children: ReactNode;
}

export default function ModernAppPage({
  variant = "list",
  title,
  description,
  count,
  titleAdornment,
  meta,
  titleMaxLines,
  actions,
  toolbar,
  children,
}: ModernAppPageProps) {
  if (variant === "workbench") {
    return (
      <Box
        component="main"
        data-app-page="workbench"
        sx={{
          width: "100%",
          height: "calc(100dvh - var(--lh-topbar-h))",
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
        }}
      >
        {toolbar}
        {children}
      </Box>
    );
  }

  const hasHeader = Boolean(title);
  const hasTop = hasHeader || Boolean(toolbar);

  return (
    <Box
      component="main"
      data-app-page={variant}
      sx={{
        width: "100%",
        maxWidth: CHROME.pageMax,
        mx: "auto",
        px: {
          xs: `${CHROME.pagePad.xs}px`,
          md: `${CHROME.pagePad.md}px`,
          lg: `${CHROME.pagePad.lg}px`,
        },
        pt: 3.5,
        pb: 6,
      }}
    >
      {title ? (
        <ModernPageHeader
          title={title}
          subtitle={description}
          count={count}
          titleAdornment={titleAdornment}
          meta={meta}
          titleMaxLines={titleMaxLines}
          actionAlign="start"
          action={
            actions ? (
              <Box
                data-testid="app-page-actions"
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  flexWrap: "wrap",
                  "& .lh-admin-btn-label": { display: { xs: "none", sm: "inline" } },
                  "& .MuiButton-root:has(.lh-admin-btn-label)": {
                    minWidth: { xs: 36, sm: "auto" },
                    px: { xs: 1, sm: 1.5 },
                    "& .MuiButton-startIcon": {
                      mr: { xs: 0, sm: 1 },
                      ml: { xs: 0, sm: -0.5 },
                    },
                  },
                }}
              >
                {actions}
              </Box>
            ) : undefined
          }
          sx={{ mb: 0, minHeight: 64 }}
        />
      ) : null}

      {toolbar ? (
        <Box data-testid="app-page-toolbar" sx={hasHeader ? { mt: 2.5 } : undefined}>
          {toolbar}
        </Box>
      ) : null}

      <Box
        data-testid="app-page-body"
        sx={{
          mt: hasTop ? 3 : 0,
          ...(variant === "form" ? { maxWidth: tokens.layout.reading } : {}),
        }}
      >
        {children}
      </Box>
    </Box>
  );
}
