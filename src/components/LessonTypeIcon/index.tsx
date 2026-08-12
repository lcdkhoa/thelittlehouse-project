"use client";

import { Box } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ComponentType } from "react";
import type { LessonType } from "@/lib/validation";
import { radius } from "@/styles/brand.config";
import {
  LESSON_TYPE_COLOR_VAR,
  LESSON_TYPE_RGB_VAR,
  LESSON_TYPE_WASH_VAR,
} from "@/styles/lesson-type-colors";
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

const vars = (t: LessonType) => ({
  color: `var(${LESSON_TYPE_COLOR_VAR[t]})`,
  wash: `var(${LESSON_TYPE_WASH_VAR[t]})`,
  /** Bộ ba kênh "r g b" cho call site cần alpha riêng: `rgba(${rgb} / 0.08)`. */
  rgb: `var(${LESSON_TYPE_RGB_VAR[t]})`,
});

/**
 * Sáu "phòng học" (Playful-Editorial §6): mỗi loại bài có màu + line-icon riêng.
 * Nguồn duy nhất, dùng chung cho editor của giáo viên và bề mặt học sinh.
 *
 * Màu đi qua biến CSS `--lh-lesson-*` (D-383) chứ KHÔNG qua token semantic MUI:
 * đo được là 6 token semantic không đủ hue — `tia-sang` khai
 * `primary[600] === info[600] === "#026597"` nên chỉ còn 5 hue phân biệt cho 6
 * loại bài, tức bất khả thi chứ không phải khó. Dùng biến CSS cũng để
 * `SkinThemeProvider` bọc lại được theo subtree, nhờ đó học sinh thấy màu theo
 * skin của CHỦ khoá học.
 */
export const LESSON_TYPE_META: Record<
  LessonType,
  { color: string; wash: string; rgb: string; Icon: ComponentType<IconProps> }
> = {
  READING: { ...vars("READING"), Icon: BookOpenIcon },
  VIDEO: { ...vars("VIDEO"), Icon: PlayIcon },
  AUDIO: { ...vars("AUDIO"), Icon: HeadphonesIcon },
  QUIZ: { ...vars("QUIZ"), Icon: HelpIcon },
  DISCUSSION: { ...vars("DISCUSSION"), Icon: ChatIcon },
  ASSIGNMENT: { ...vars("ASSIGNMENT"), Icon: FileIcon },
};

/**
 * LessonTypeIcon — a lesson type's identity. `tile` (default) renders a
 * soft-tinted rounded square holding the icon, which tilts/scales on hover
 * (suppressed under reduced-motion); `tile={false}` renders just the icon
 * (inline, e.g. the player rail). Color comes from the type's `--lh-lesson-*` var.
 */
export default function LessonTypeIcon({
  type,
  size = 32,
  tile = true,
  sx,
  "data-testid": dataTestId,
}: {
  type: LessonType;
  size?: number;
  tile?: boolean;
  sx?: SxProps<Theme>;
  /**
   * Chuyển thẳng xuống `IconBase` (nó đã nhận prop này). Phải là prop tường minh
   * chứ không phải `data-*` tuỳ ý: `IconBase` KHÔNG spread `...rest`, nên mọi
   * `data-*` khác bị bỏ rơi im lặng và test bám vào nó sẽ "xanh rỗng".
   */
  "data-testid"?: string;
}) {
  const meta = LESSON_TYPE_META[type];
  const Icon = meta.Icon;

  if (!tile) {
    return (
      <Icon
        size={size}
        data-testid={dataTestId}
        sx={[{ color: meta.color }, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}
      />
    );
  }

  return (
    <Box
      sx={[
        {
          width: size,
          height: size,
          borderRadius: `${radius.sm}px`,
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
          // Wash tính trước ở tầng biến CSS (không dùng `color-mix`: repo chưa có
          // tiền lệ nào), nên ở đây không cần channel triple từ theme nữa.
          bgcolor: meta.wash,
          color: meta.color,
          "& > svg": { transition: "transform 0.15s ease" },
          "@media (hover: hover)": {
            "&:hover > svg": { transform: "rotate(-4deg) scale(1.08)" },
          },
          "@media (prefers-reduced-motion: reduce)": {
            "& > svg": { transition: "none" },
            "&:hover > svg": { transform: "none" },
          },
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      <Icon size={Math.round(size * 0.55)} data-testid={dataTestId} />
    </Box>
  );
}
