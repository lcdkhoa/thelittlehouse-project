"use client";

import { Box, FormHelperText, Typography, type SxProps, type Theme } from "@mui/material";
import type { ReactNode } from "react";
import ModernHelpTooltip from "@/components/ModernHelpTooltip";
import { useTranslation } from "@/contexts/LocaleContext";

export type ModernFieldProps = {
  /**
   * Stable id — required for BOTH `aria-describedby` (same rule as MUI
   * TextField) and `aria-labelledby`. Without it the group has no accessible
   * name at all, so treat it as mandatory whenever `label` is set.
   */
  id?: string;
  label?: ReactNode;
  /**
   * Explanatory tooltip beside the label. Replaces `FieldLabel`'s `hint` (Đ-7).
   * Named "More information about <label>" rather than the label itself — see
   * ModernTextField for why sharing the name breaks screen readers.
   */
  hint?: string;
  required?: boolean;
  error?: boolean;
  helperText?: ReactNode;
  children: ReactNode;
  sx?: SxProps<Theme>;
};

/**
 * ModernField — label + children + helper/error wrapper for non-input controls
 * (chip groups, toggles, dropzones). Does not teach those primitives about
 * form errors; the wrapper owns the chrome.
 *
 * The group is named with `aria-labelledby`, NOT `<label htmlFor>` — a label
 * cannot name a `div`, so the old `htmlFor` was inert (Đ-7 / D-384). Because
 * the wrapper now owns the name, children must NOT repeat it: an inner
 * `aria-label` equal to the label produces two nested groups with the same
 * accessible name.
 */
export default function ModernField({
  id,
  label,
  hint,
  required = false,
  error = false,
  helperText,
  children,
  sx,
}: ModernFieldProps) {
  const { t } = useTranslation();
  const helperId = helperText && id ? `${id}-helper-text` : undefined;
  const hasLabel = label != null && label !== "";
  const labelId = hasLabel && id ? `${id}-label` : undefined;

  return (
    <Box
      sx={[
        { display: "flex", flexDirection: "column", gap: 0.5 },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {hasLabel && (
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
          {/* NOT `component="label" htmlFor={id}`: the target is a
              `<div role="group">`, and HTML only lets a <label> name a
              *labelable* element. Measured with a probe test — getByLabelText
              THREW ("non-labellable") and getByRole("group",{name}) found
              nothing, i.e. this label never actually named anything.
              `aria-labelledby` is the only way to name a group. */}
          <Typography
            component="span"
            id={labelId}
            variant="subtitle2"
            sx={{ color: error ? "error.main" : "text.primary" }}
          >
            {label}
            {required ? (
              <Box component="span" aria-hidden sx={{ ml: 0.25 }}>
                *
              </Box>
            ) : null}
          </Typography>
          {hint ? (
            <ModernHelpTooltip
              title={hint}
              variant="info"
              bare
              ariaLabel={
                typeof label === "string" ? t("common.moreInfoAbout", { field: label }) : undefined
              }
            />
          ) : null}
        </Box>
      )}
      <Box
        id={id}
        role="group"
        aria-labelledby={labelId}
        aria-invalid={error || undefined}
        aria-describedby={helperId}
      >
        {children}
      </Box>
      {helperText != null && helperText !== "" && (
        <FormHelperText id={helperId} error={error} sx={{ mx: 0, mt: 0 }}>
          {helperText}
        </FormHelperText>
      )}
    </Box>
  );
}
