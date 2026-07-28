"use client";

import { Box } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ComponentType } from "react";
import type { LessonType } from "@/lib/validation";
import { radius } from "@/styles/brand.config";
import {
  BookOpenIcon,
  PlayIcon,
  HeadphonesIcon,
  HelpIcon,
  ChatIcon,
  FileIcon,
  type IconProps,
} from "@/components/icons";

// Re-exported so the existing `import { type LessonType } from "@/components/LessonTypeIcon"`
// call sites keep working; the definition itself lives in @/lib/validation next to
// LESSON_TYPES, where pure/server code can reach it too (D-282).
export type { LessonType };
export type LessonPaletteKey = "primary" | "secondary" | "success" | "error" | "info";

/**
 * The four (+assignment) lesson-type "rooms" (Playful-Editorial §6): each type
 * owns a palette + a custom line-icon. Single source shared by the teacher
 * editor and the player rail — replaces the duplicated local meta maps.
 */
export const LESSON_TYPE_META: Record<
  LessonType,
  { palette: LessonPaletteKey; Icon: ComponentType<IconProps> }
> = {
  READING: { palette: "primary", Icon: BookOpenIcon },
  VIDEO: { palette: "error", Icon: PlayIcon },
  AUDIO: { palette: "info", Icon: HeadphonesIcon },
  QUIZ: { palette: "secondary", Icon: HelpIcon },
  DISCUSSION: { palette: "success", Icon: ChatIcon },
  ASSIGNMENT: { palette: "info", Icon: FileIcon },
};

/**
 * LessonTypeIcon — a lesson type's identity. `tile` (default) renders a
 * soft-tinted rounded square holding the icon, which tilts/scales on hover
 * (suppressed under reduced-motion); `tile={false}` renders just the icon
 * (inline, e.g. the player rail). Color derives from the type's palette token.
 */
export default function LessonTypeIcon({
  type,
  size = 32,
  tile = true,
  sx,
}: {
  type: LessonType;
  size?: number;
  tile?: boolean;
  sx?: SxProps<Theme>;
}) {
  const meta = LESSON_TYPE_META[type];
  const Icon = meta.Icon;

  if (!tile) {
    return (
      <Icon
        size={size}
        sx={[{ color: `${meta.palette}.main` }, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}
      />
    );
  }

  return (
    <Box
      sx={[
        (theme) => ({
          width: size,
          height: size,
          borderRadius: `${radius.sm}px`,
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
          bgcolor: `rgba(${(theme.vars || theme).palette[meta.palette].mainChannel} / 0.12)`,
          color: `${meta.palette}.main`,
          "& > svg": { transition: "transform 0.15s ease" },
          "@media (hover: hover)": {
            "&:hover > svg": { transform: "rotate(-4deg) scale(1.08)" },
          },
          "@media (prefers-reduced-motion: reduce)": {
            "& > svg": { transition: "none" },
            "&:hover > svg": { transform: "none" },
          },
        }),
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      <Icon size={Math.round(size * 0.55)} />
    </Box>
  );
}
