"use client";

import { Backdrop, Box, CircularProgress, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useTranslation } from "@/contexts/LocaleContext";

interface LoadingOverlayProps {
  /** Whether the overlay is visible. Wire this to your `busy`/`saving` state. */
  open: boolean;
  /** Optional message under the spinner. Defaults to the shared "Processing…" string. */
  label?: string;
}

/**
 * LoadingOverlay — a shared, theme-aware blocking spinner shown while an async
 * action is in flight (API calls, deletes, reorders). Drop it into any view and
 * drive `open` from the local `busy`/`saving` state so users get clear feedback
 * that something is happening. Covers the whole nearest positioned ancestor;
 * render it at the root of a page/section for a full-screen effect.
 */
export default function LoadingOverlay({ open, label }: LoadingOverlayProps) {
  const { t } = useTranslation();
  return (
    <Backdrop
      open={open}
      sx={(theme) => ({
        position: "fixed",
        zIndex: theme.zIndex.modal + 1,
        color: theme.palette.primary.main,
        backgroundColor: alpha(theme.palette.background.default, 0.55),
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
          borderRadius: "16px",
          bgcolor: "background.paper",
          boxShadow: 6,
        }}
      >
        <CircularProgress size={36} thickness={4} />
        <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 500 }}>
          {label ?? t("common.processing")}
        </Typography>
      </Box>
    </Backdrop>
  );
}
