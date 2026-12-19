import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernSaveStatus from ".";

const meta = {
  title: "Feedback/ModernSaveStatus",
  component: ModernSaveStatus,
  args: { dirty: false },
} satisfies Meta<typeof ModernSaveStatus>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default save-state indicator for exploring dirty and saved states. */
export const Playground: Story = {};

/** Use while the editor has unsaved changes and autosave has not fired yet. */
export const Dirty: Story = {
  args: { dirty: true },
};

/** Use right after a successful save when the exact save time is known. */
export const Saved: Story = {
  args: { dirty: false, savedAt: "2026-12-19T08:30:00.000Z" },
};

/** Use when the document is in sync and no save timestamp needs showing. */
export const Clean: Story = {
  args: { dirty: false },
};
