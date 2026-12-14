import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import ModernTextField from ".";

const meta = {
  title: "Inputs/ModernTextField",
  component: ModernTextField,
  args: {
    id: "course-title",
    label: "Tên khoá học",
    placeholder: "VD: Toán lớp 6",
    onChange: fn(),
  },
  argTypes: {
    kind: { control: "select", options: ["text", "textarea", "password", "search"] },
    labelPlacement: { control: "inline-radio", options: ["floating", "above"] },
  },
} satisfies Meta<typeof ModernTextField>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default text field with floating label for standard form inputs. */
export const Playground: Story = {};

/** Use for Tier 1 field-owned validation errors (D-317→D-324): red border and helper text. */
export const FieldError: Story = {
  args: { error: true, helperText: "Tên khoá học đã tồn tại", defaultValue: "Toán 6" },
};

/** Use in authoring drawers where a static label sits above the input with an optional hint. */
export const LabelAbove: Story = { args: { labelPlacement: "above", hint: "Tối đa 120 ký tự" } };

/** Use for secret inputs with a built-in visibility toggle. */
export const Password: Story = { args: { id: "pw", kind: "password", label: "Mật khẩu" } };

/** Use for inline search inputs with a leading search icon. */
export const Search: Story = {
  args: { id: "q", kind: "search", label: undefined, placeholder: "Tìm khoá học" },
};

/** Use for multi-line descriptions with manual vertical resize. */
export const Textarea: Story = {
  args: { id: "desc", kind: "textarea", label: "Mô tả", minRows: 3 },
};

/** Use when a field is read-only or locked by permissions. */
export const Disabled: Story = { args: { disabled: true, defaultValue: "Khoá học mẫu" } };
