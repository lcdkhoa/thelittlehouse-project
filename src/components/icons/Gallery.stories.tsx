import { Box, Paper, Stack, Typography } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { ComponentType } from "react";
import * as Icons from "@/components/icons";
import type { IconProps } from "@/components/icons";

const PALETTE_COLORS = [
  "text.primary",
  "text.secondary",
  "primary.main",
  "secondary.main",
  "error.main",
  "success.main",
  "warning.main",
] as const;

type PaletteColorKey = (typeof PALETTE_COLORS)[number];

const ICON_ENTRIES = Object.entries(Icons)
  .filter(
    ([name, val]) => name.endsWith("Icon") && name !== "IconBase" && typeof val === "function",
  )
  .sort(([a], [b]) => a.localeCompare(b)) as Array<[string, ComponentType<IconProps>]>;

interface IconGalleryProps {
  /** Case-insensitive substring filter applied to the icon export name. */
  query: string;
  /** Icon width and height in pixels. */
  size: number;
  /** Semantic MUI theme palette key applied via sx. */
  color: PaletteColorKey;
}

function IconGallery({ query = "", size = 24, color = "text.primary" }: IconGalleryProps) {
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? ICON_ENTRIES.filter(([name]) => name.toLowerCase().includes(needle))
    : ICON_ENTRIES;

  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">
        Hiển thị {visible.length} / {ICON_ENTRIES.length} biểu tượng
      </Typography>
      {visible.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          Không tìm thấy biểu tượng phù hợp với từ khoá.
        </Typography>
      ) : (
        <Box
          sx={(theme) => ({
            display: "grid",
            gridTemplateColumns: `repeat(auto-fill, minmax(${theme.spacing(17.5)}, 1fr))`,
            gap: 1.5,
          })}
        >
          {visible.map(([name, IconComponent]) => (
            <Paper
              key={name}
              variant="outlined"
              sx={{
                p: 1.5,
                borderRadius: "var(--lh-radius-sm)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 1,
                textAlign: "center",
              }}
            >
              <IconComponent size={size} sx={{ color }} />
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{
                  fontFamily: "var(--font-mono)",
                  fontSize: "var(--lh-text-xs)",
                  wordBreak: "break-word",
                }}
              >
                {name}
              </Typography>
            </Paper>
          ))}
        </Box>
      )}
    </Stack>
  );
}

const meta = {
  title: "Icons/Gallery",
  component: IconGallery,
  args: {
    query: "",
    size: 24,
    color: "text.primary",
  },
  argTypes: {
    query: { control: "text" },
    size: { control: { type: "range", min: 16, max: 48, step: 4 } },
    color: { control: "select", options: PALETTE_COLORS },
  },
} satisfies Meta<typeof IconGallery>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Full icon catalog exported from `@/components/icons` with live search, size, and theme color controls. */
export const Playground: Story = {};

/** Use to verify name filtering in the icon gallery. */
export const Filtered: Story = {
  args: {
    query: "arrow",
  },
};
