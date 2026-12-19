"use client";

import { useId } from "react";
import { Backdrop, Box, CircularProgress, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";

interface ModernLoadingOverlayProps {
  /** Whether the overlay is visible. Wire this to your `busy`/`saving` state. */
  open: boolean;
  /** Optional message under the spinner. Defaults to the shared "Processing…" string. */
  label?: string;
}

/**
 * ModernLoadingOverlay — a shared, theme-aware blocking spinner shown while an async
 * action is in flight (API calls, deletes, reorders). Drop it into any view and
 * drive `open` from the local `busy`/`saving` state so users get clear feedback
 * that something is happening.
 *
 * ⚠ Phủ CẢ VIEWPORT, không phải "tổ tiên có position gần nhất" — `sx` bên dưới
 * đặt `position: fixed`. Docstring cũ ghi ngược (D-379) và đã lừa được một lượt
 * sửa: bọc trong `position: relative` KHÔNG giữ được nó. Muốn neo vào một vùng
 * thì vùng đó phải có `transform` / `filter` / `contain` — chỉ những thuộc tính
 * đó mới tạo containing block cho con `fixed`.
 */
export default function ModernLoadingOverlay({ open, label }: ModernLoadingOverlayProps) {
  const { t } = useTranslation();
  const labelId = useId();
  return (
    <Backdrop
      open={open}
      sx={(theme) => ({
        position: "fixed",
        zIndex: theme.zIndex.modal + 1,
        color: "primary.main",
        backgroundColor: `rgba(${(theme.vars || theme).palette.background.defaultChannel} / 0.55)`,
        backdropFilter: "blur(2px)",
      })}
    >
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 1.5,
          px: 3,
          py: 2.5,
          borderRadius: "var(--lh-radius-md)",
          bgcolor: "background.paper",
          boxShadow: 6,
        }}
      >
        <CircularProgress size={36} thickness={4} aria-labelledby={labelId} />
        <Typography id={labelId} variant="body2" sx={{ color: "text.secondary", fontWeight: 500 }}>
          {label ?? t("common.processing")}
        </Typography>
      </Box>
    </Backdrop>
  );
}
