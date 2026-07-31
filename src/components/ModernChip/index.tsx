"use client";

import { Chip, type ChipProps } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";
import { SparkleIcon } from "@/components/icons";

export type ChipTone =
  "neutral" | "success" | "warning" | "error" | "info" | "son" | "ultra" | "brand";

export interface ModernChipProps extends Omit<ChipProps, "color" | "icon" | "variant"> {
  /** Semantic tone. Defaults to "neutral". `ultra` = straw + sparkle. */
  tone?: ChipTone;
  /** Optional leading icon (overrides the tone default). */
  icon?: ReactNode;
  /**
   * Trạng thái bật/tắt cho chip dùng làm bộ lọc (ModernFilter). Khi truyền, chip
   * nhận `aria-pressed` để trình đọc màn hình hiểu đây là nút hai trạng thái.
   * Bỏ trống ⇒ chip hiển thị bình thường, không có ngữ nghĩa bật/tắt.
   */
  selected?: boolean;
}

/**
 * ModernChip — the canonical Playful-Editorial status chip (spec §6). radius 8 +
 * weight 600 come from the theme MuiChip override; `tone` sets the color from
 * semantic tokens (feedback ≠ brand: leaf/crimson for success/error). `ultra`
 * (straw + sparkle) marks the paid tier; `son` is the rare celebration accent.
 */
const toneSx: Record<ChipTone, SxProps<Theme>> = {
  neutral: (theme) => {
    const p = (theme.vars || theme).palette;
    return { backgroundColor: p.action.hover, color: p.text.secondary };
  },
  success: (theme) => {
    const p = (theme.vars || theme).palette;
    return { backgroundColor: `rgba(${p.success.mainChannel} / 0.14)`, color: p.success.dark };
  },
  warning: (theme) => {
    const p = (theme.vars || theme).palette;
    return { backgroundColor: `rgba(${p.warning.mainChannel} / 0.16)`, color: p.warning.dark };
  },
  error: (theme) => {
    const p = (theme.vars || theme).palette;
    return { backgroundColor: `rgba(${p.error.mainChannel} / 0.14)`, color: p.error.dark };
  },
  info: (theme) => {
    const p = (theme.vars || theme).palette;
    return { backgroundColor: `rgba(${p.info.mainChannel} / 0.14)`, color: p.info.dark };
  },
  son: (theme) => {
    const p = (theme.vars || theme).palette;
    return { backgroundColor: `rgba(${p.secondary.mainChannel} / 0.16)`, color: p.secondary.dark };
  },
  brand: (theme) => {
    const p = (theme.vars || theme).palette;
    return { backgroundColor: p.primary.main, color: p.primary.contrastText };
  },
  ultra: (theme) => {
    const p = (theme.vars || theme).palette;
    return {
      backgroundColor: p.warning.main,
      color: p.warning.contrastText,
      "& .MuiChip-icon": { color: p.warning.contrastText },
    };
  },
};

const selectedSx: SxProps<Theme> = (theme) => {
  const p = (theme.vars || theme).palette;
  return {
    backgroundColor: `rgba(${p.primary.mainChannel} / 0.09)`,
    color: p.primary.main,
    border: `1px solid ${p.primary.main}`,
    fontWeight: 700,
    "&:hover": { backgroundColor: `rgba(${p.primary.mainChannel} / 0.16)` },
  };
};

export default function ModernChip({
  tone = "neutral",
  icon,
  selected,
  sx,
  ...props
}: ModernChipProps) {
  const resolvedIcon = icon ?? (tone === "ultra" ? <SparkleIcon size={15} /> : undefined);
  return (
    <Chip
      size="small"
      data-tone={tone}
      icon={resolvedIcon as ChipProps["icon"]}
      aria-pressed={selected !== undefined ? selected : undefined}
      sx={[
        toneSx[tone],
        ...(selected ? [selectedSx] : []),
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
      {...props}
    />
  );
}
