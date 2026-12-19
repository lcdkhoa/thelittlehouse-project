"use client";

import { useId } from "react";
import {
  Box,
  Dialog,
  IconButton,
  Typography,
  useMediaQuery,
  useTheme,
  type Breakpoint,
  type SxProps,
  type Theme,
} from "@mui/material";
import { XIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

interface ModernDialogProps {
  open: boolean;
  onClose: () => void;
  /** Header title, e.g. "Xóa bài viết", "Thông báo". */
  title: React.ReactNode;
  /** Optional icon shown left of the title. */
  icon?: React.ReactNode;
  /** Main content area. */
  children: React.ReactNode;
  /** Footer controls (e.g. Cancel / OK buttons). Hidden when omitted. */
  footer?: React.ReactNode;
  /** Show the close (×) button in the header. Defaults to false. */
  showClose?: boolean;
  maxWidth?: Breakpoint;
  /** Optional fixed width in px (clamped to `min(<width>px, 100% - 48px)`). */
  width?: number;
  /** Optional fixed height in px (clamped to `min(<height>px, 100% - 48px)`). */
  height?: number;
  /** Switch to fullScreen below this breakpoint. */
  fullScreenBelow?: "sm" | "md";
  /** Optional sx overrides for the scrollable content wrapper. */
  contentSx?: SxProps<Theme>;
}

/**
 * ModernDialog — shared dialog shell with three regions: header (title),
 * content (children) and footer (controls). Pine palette, light-only: rounded
 * corners (radius.lg), soft border + primary-tinted glow (Playful-Editorial §6).
 */
export default function ModernDialog({
  open,
  onClose,
  title,
  icon,
  children,
  footer,
  showClose = false,
  maxWidth = "xs",
  width,
  height,
  fullScreenBelow,
  contentSx,
}: ModernDialogProps) {
  const theme = useTheme();
  const titleId = useId();
  const { t } = useTranslation();
  const belowBreakpoint = useMediaQuery(theme.breakpoints.down(fullScreenBelow ?? "sm"), {
    noSsr: true,
  });
  const isFullScreen = Boolean(fullScreenBelow && belowBreakpoint);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      aria-labelledby={titleId}
      maxWidth={width ? false : maxWidth}
      fullWidth={!width}
      fullScreen={isFullScreen}
      slotProps={{
        paper: {
          sx: (t) => {
            const p = (t.vars || t).palette;
            return {
              position: "relative",
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
              ...(width && !isFullScreen ? { width: `min(${width}px, 100% - 48px)` } : {}),
              ...(height && !isFullScreen ? { height: `min(${height}px, 100% - 48px)` } : {}),
              maxHeight: isFullScreen ? "100%" : height ? "calc(100% - 48px)" : "calc(100% - 64px)",
              borderRadius: isFullScreen ? 0 : "var(--lh-radius-lg)",
              border: isFullScreen ? "none" : `1px solid ${p.divider}`,
              backgroundImage: "none",
              background: `linear-gradient(145deg, ${p.background.paper} 0%, ${p.background.body} 100%)`,
              boxShadow: `0 12px 40px rgba(${p.primary.mainChannel} / 0.18)`,
            };
          },
        },
      }}
    >
      {/* ── Header ── */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1.25,
          px: { xs: 2, sm: 3 },
          pt: 2.5,
          pb: 1.75,
          flexShrink: 0,
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        {icon && (
          <Box sx={{ display: "flex", alignItems: "center", color: "primary.main" }}>{icon}</Box>
        )}
        <Typography
          id={titleId}
          variant="subtitle1"
          component="h2"
          sx={{ fontWeight: 700, letterSpacing: "-0.01em", flex: 1, lineHeight: 1.3 }}
        >
          {title}
        </Typography>
        {showClose && (
          <IconButton
            aria-label={t("common.close")}
            onClick={onClose}
            size="small"
            sx={{ color: "text.secondary", mr: -0.5 }}
          >
            <XIcon size={18} />
          </IconButton>
        )}
      </Box>

      {/* ── Content ── */}
      <Box
        sx={[
          { px: { xs: 2, sm: 3 }, py: 2.5, flex: 1, minHeight: 0, overflowY: "auto" },
          ...(Array.isArray(contentSx) ? contentSx : contentSx ? [contentSx] : []),
        ]}
      >
        {children}
      </Box>

      {/* ── Footer ── */}
      {footer && (
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 1.25,
            px: { xs: 2, sm: 3 },
            py: 2,
            flexShrink: 0,
            borderTop: "1px solid",
            borderColor: "divider",
          }}
        >
          {footer}
        </Box>
      )}
    </Dialog>
  );
}
