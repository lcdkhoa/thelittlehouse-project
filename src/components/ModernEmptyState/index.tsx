"use client";

import { Box, Paper, Typography, type SxProps, type Theme } from "@mui/material";
import { radius } from "@/styles/brand.config";

interface ModernEmptyStateProps {
  /** Large leading icon, e.g. <SchoolOutlined />. Sized/tinted by the wrapper. */
  icon: React.ReactNode;
  /** Optional bold headline above the description. */
  title?: string;
  description: React.ReactNode;
  /** Optional CTA rendered under the description (e.g. a Button). */
  action?: React.ReactNode;
  sx?: SxProps<Theme>;
}

/**
 * ModernEmptyState — the shared "nothing here yet" card (icon + text on a
 * bordered Paper), extracted from the My Learning course list so every empty
 * tab (in progress / completed / notes / certificates) reads the same.
 */
export default function ModernEmptyState({
  icon,
  title,
  description,
  action,
  sx,
}: ModernEmptyStateProps) {
  return (
    <Paper
      elevation={1}
      sx={[
        {
          p: 3,
          borderRadius: `${radius.md}px`,
          border: "1px solid",
          borderColor: "divider",
          textAlign: "center",
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", py: 4 }}>
        <Box
          sx={(theme) => ({
            display: "inline-grid",
            placeItems: "center",
            width: 76,
            height: 76,
            mb: 2,
            borderRadius: `${radius.md}px`,
            bgcolor: `rgba(${(theme.vars || theme).palette.primary.mainChannel} / 0.1)`,
            color: "primary.main",
            // KHÔNG sizing icon ở đây (D-383). `IconBase` ghi width/height làm
            // ATTRIBUTE của SVG, mà CSS `font-size` không đổi được attribute —
            // quy tắc `"& > svg": { fontSize: 38 }` cũ là code chết (di sản bộ icon
            // MUI dùng `width:1em`, sót lại sau D-337→341). Cỡ do call site truyền
            // `size={32}` tường minh.
          })}
        >
          {icon}
        </Box>
        {title ? (
          <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 0.75 }}>
            {title}
          </Typography>
        ) : null}
        <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 380, mx: "auto" }}>
          {description}
        </Typography>
        {action ? <Box sx={{ mt: 2.5 }}>{action}</Box> : null}
      </Box>
    </Paper>
  );
}
