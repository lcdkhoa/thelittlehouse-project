import { Stack } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { CheckCircleIcon } from "@/components/icons";
import ModernChip, { type ChipTone } from ".";

const TONES: ChipTone[] = [
  "neutral",
  "success",
  "warning",
  "error",
  "info",
  "son",
  "ultra",
  "brand",
];

const meta = {
  title: "Data/ModernChip",
  component: ModernChip,
  args: { label: "Đang học", tone: "neutral" },
  argTypes: { tone: { control: "select", options: TONES } },
} satisfies Meta<typeof ModernChip>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default status chip for exploring tone, icon, and interactive props. */
export const Playground: Story = {};

/** Compare all eight semantic tones side by side. */
export const AllTones: Story = {
  render: () => (
    <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }}>
      {TONES.map((tone) => (
        <ModernChip key={tone} tone={tone} label={tone} />
      ))}
    </Stack>
  ),
};

/** Use for toggleable filter chips where active selection sets aria-pressed. */
export const Selected: Story = {
  args: {
    label: "Toán học",
    selected: true,
    onClick: fn(),
  },
};

/** Use when a status pill needs a custom leading icon instead of the tone default. */
export const WithCustomIcon: Story = {
  args: {
    tone: "success",
    label: "Đã hoàn thành",
    icon: <CheckCircleIcon size={15} />,
  },
};

/** Use when the user can remove a tag or active filter chip. */
export const Deletable: Story = {
  args: {
    tone: "info",
    label: "Lớp 10A1",
    onDelete: fn(),
  },
};
