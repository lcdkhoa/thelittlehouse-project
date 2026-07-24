"use client";

import { Box, Paper, Stack, Typography } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";
import { tokens } from "@/styles/color";

export interface ModernInformationCardProps {
  /** Nhãn eyebrow (uppercase, letter-spacing, primary.main). */
  title: string;
  /** Icon đứng trước title. */
  icon?: ReactNode;
  /** Body của card. */
  children: ReactNode;
  /** Hàng footer (button / chip). */
  actions?: ReactNode;
  /** Style bổ sung merge vào Paper. */
  sx?: SxProps<Theme>;
}

/**
 * ModernInformationCard — vỏ sidebar dùng chung: Paper (elevation 0, radius.md,
 * p 2.5) + header eyebrow (icon tùy chọn + title uppercase primary) + slot body
 * (`children`) + slot footer (`actions`). Thay cho InstructorCard / QaPlaceholderCard
 * / khối "Course details" từng inline riêng trong CourseOverview.
 */
export default function ModernInformationCard({
  title,
  icon,
  children,
  actions,
  sx,
}: ModernInformationCardProps) {
  return (
    <Paper
      elevation={0}
      sx={[
        { borderRadius: `${tokens.radius.md}px`, p: 2.5 },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        {icon}
        <Typography
          sx={{
            fontSize: 10.5,
            fontWeight: 700,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: "primary.main",
          }}
        >
          {title}
        </Typography>
      </Stack>
      <Box sx={{ mt: 1.5 }}>{children}</Box>
      {actions ? <Box sx={{ mt: 1.5 }}>{actions}</Box> : null}
    </Paper>
  );
}
