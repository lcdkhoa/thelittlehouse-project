import { Stack } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState, type FormEvent } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernTextField from "@/components/ModernTextField";
import { useLocale } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { resolveFieldError } from "@/lib/resolve-field-error";

type ErrorScenario = "field" | "form" | "system";

interface FormErrorsDemoProps {
  /** Selects which fake server error envelope the submit handler returns. */
  scenario: ErrorScenario;
}

const FAKE_ENVELOPES: Record<
  ErrorScenario,
  { status: number; body: { error: string; field?: string } }
> = {
  field: { status: 400, body: { field: "slug", error: "errors.field.slugReserved" } },
  form: { status: 409, body: { error: "errors.conflict" } },
  system: { status: 500, body: { error: "errors.generic" } },
};

/**
 * Reference 3-tier form error implementation (D-317→D-324) using `useFormErrors`
 * and `resolveFieldError` (falls back unknown keys to `errors.validation`).
 */
function FormErrorsDemo({ scenario }: FormErrorsDemoProps) {
  const { t } = useLocale();
  const snackbar = useSnackbar();
  const [slug, setSlug] = useState("toan-6");

  const form = useFormErrors({
    t,
    onSystemError: snackbar.error,
    idPrefix: "pattern",
  });

  const handleSlugChange = (next: string) => {
    setSlug(next);
    if (form.fieldErrors.slug) {
      if (!next.trim()) {
        form.setFieldError("slug", resolveFieldError(t, "errors.field.required"));
      } else {
        form.clearField("slug");
      }
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const { status, body } = FAKE_ENVELOPES[scenario];
    form.applyError(body, status);
  };

  return (
    <Stack component="form" onSubmit={handleSubmit} noValidate spacing={2} sx={{ maxWidth: 480 }}>
      {form.formError && (
        <ModernAlert {...form.formErrorProps} severity="error">
          {form.formError}
        </ModernAlert>
      )}
      <ModernTextField
        {...form.fieldProps("slug", "Ví dụ: toan-6")}
        label="Đường dẫn khoá học"
        value={slug}
        onChange={(e) => handleSlugChange(e.target.value)}
      />
      <ModernButton type="submit" buttonVariant="primary">
        Lưu khoá học
      </ModernButton>
    </Stack>
  );
}

const meta = {
  title: "Patterns/FormErrors",
  component: FormErrorsDemo,
  args: {
    scenario: "field",
  },
  argTypes: {
    scenario: {
      control: "inline-radio",
      options: ["field", "form", "system"],
    },
  },
} satisfies Meta<typeof FormErrorsDemo>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default 3-tier form error demo (starts in tier-1 field error scenario). */
export const Playground: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Lưu khoá học/i }));
    const input = canvas.getByLabelText(/Đường dẫn khoá học/i);
    await waitFor(() => expect(input).toHaveAttribute("aria-invalid", "true"));
    await waitFor(() => expect(input).toHaveFocus());
  },
};

/** Tier 1: field-owned error (`{ field: "slug", error }`) paints the input red, sets helperText, and focuses it. */
export const FieldError: Story = {
  args: { scenario: "field" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Lưu khoá học/i }));
    const input = canvas.getByLabelText(/Đường dẫn khoá học/i);
    await waitFor(() => expect(input).toHaveAttribute("aria-invalid", "true"));
    await expect(canvas.getByText(/giữ chỗ|reserved/i)).toBeInTheDocument();
    await waitFor(() => expect(input).toHaveFocus());
  },
};

/** Tier 2: business error without a `field` renders a top `ModernAlert severity="error"` banner. */
export const FormBanner: Story = {
  args: { scenario: "form" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Lưu khoá học/i }));
    const alert = await canvas.findByRole("alert");
    await expect(alert).toHaveTextContent(/tồn tại|already exists/i);
  },
};

/** Tier 3: 500 / thrown system failure routes to `useSnackbar().error(...)` toast. */
export const SystemToast: Story = {
  args: { scenario: "system" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Lưu khoá học/i }));
    const body = within(document.body);
    const toast = await body.findByText(/lỗi|wrong/i);
    await expect(toast).toBeInTheDocument();
  },
};
