import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { BookOpenIcon, FileIcon, StackIcon } from "@/components/icons";
import ModernImportButton, { type ModernImportOption } from ".";

const DEFAULT_OPTIONS: ModernImportOption[] = [
  {
    id: "docx",
    label: "Từ tệp Word (.docx)",
    icon: <FileIcon size={18} />,
    onClick: fn(),
  },
  {
    id: "json",
    label: "Từ tệp JSON",
    icon: <BookOpenIcon size={18} />,
    onClick: fn(),
  },
  {
    id: "bank",
    label: "Từ ngân hàng câu hỏi",
    icon: <StackIcon size={18} />,
    locked: true,
    onClick: fn(),
  },
];

const meta = {
  title: "Actions/ModernImportButton",
  component: ModernImportButton,
  args: {
    label: "Nhập câu hỏi",
    options: DEFAULT_OPTIONS,
    disabled: false,
    buttonVariant: "secondary",
  },
  argTypes: {
    buttonVariant: {
      control: "select",
      options: ["primary", "secondary", "ghost", "son", "straw", "danger"],
    },
  },
} satisfies Meta<typeof ModernImportButton>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default outlined import menu trigger for grouping multiple import sources. */
export const Playground: Story = {};

/** Use to preview the expanded menu with unlocked, locked, and disabled import sources. */
export const MenuOpen: Story = {
  args: {
    options: [
      ...DEFAULT_OPTIONS,
      {
        id: "csv",
        label: "Từ tệp CSV (đang bảo trì)",
        disabled: true,
        onClick: fn(),
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button"));
    const body = within(document.body);
    await expect(body.getByRole("menu")).toBeInTheDocument();
  },
};

/** Use when one or more import sources require a higher plan and show a lock icon to open upgrade. */
export const WithLockedOptions: Story = {
  args: {
    options: [
      { id: "docx", label: "Từ tệp Word (.docx)", icon: <FileIcon size={18} />, onClick: fn() },
      { id: "bank", label: "Ngân hàng câu hỏi (Premium)", locked: true, onClick: fn() },
    ],
  },
};

/** Use when importing is temporarily blocked (e.g. read-only view or active submission lock). */
export const Disabled: Story = {
  args: { disabled: true },
};

/** Use when no import sources are available; the trigger disables automatically when options is empty. */
export const EmptyOptions: Story = {
  args: { options: [] },
};
