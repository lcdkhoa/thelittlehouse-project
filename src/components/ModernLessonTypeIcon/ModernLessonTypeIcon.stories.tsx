import { Stack, Typography } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernLessonTypeIcon, { LESSON_TYPE_META, type LessonType } from ".";

const TYPES = Object.keys(LESSON_TYPE_META) as LessonType[];

const TYPE_LABELS: Record<LessonType, string> = {
  READING: "Đọc",
  VIDEO: "Video",
  AUDIO: "Nghe",
  QUIZ: "Bài kiểm tra",
  DISCUSSION: "Thảo luận",
  ASSIGNMENT: "Bài tập",
};

const meta = {
  title: "Data/ModernLessonTypeIcon",
  component: ModernLessonTypeIcon,
  args: { type: "READING" },
} satisfies Meta<typeof ModernLessonTypeIcon>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default lesson-type icon for exploring type, size, and tile props. */
export const Playground: Story = {};

/** Use to compare every lesson type's colour and glyph when picking one for a new surface. */
export const AllTypes: Story = {
  render: () => (
    <Stack direction="row" sx={{ flexWrap: "wrap", alignItems: "center", gap: 2 }}>
      {TYPES.map((type) => (
        <Stack key={type} direction="row" sx={{ alignItems: "center", gap: 1 }}>
          <ModernLessonTypeIcon type={type} />
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            {TYPE_LABELS[type]}
          </Typography>
        </Stack>
      ))}
    </Stack>
  ),
};

/** Use inline (player rail, text rows) where the tinted tile would be too heavy. */
export const NoTile: Story = {
  args: { type: "VIDEO", tile: false },
};
