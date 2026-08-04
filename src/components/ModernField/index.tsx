"use client";

import { Box, FormHelperText, Typography, type SxProps, type Theme } from "@mui/material";
import type { ReactNode } from "react";

export type ModernFieldProps = {
  /** Stable id — required for aria-describedby (same rule as MUI TextField). */
  id?: string;
  label?: ReactNode;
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
 */
export default function ModernField({
  id,
  label,
  required = false,
  error = false,
  helperText,
  children,
  sx,
}: ModernFieldProps) {
  const helperId = helperText && id ? `${id}-helper-text` : undefined;

  return (
    <Box
      sx={[
        { display: "flex", flexDirection: "column", gap: 0.5 },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {label != null && label !== "" && (
        <Typography
          component="label"
          htmlFor={id}
          variant="caption"
          sx={{
            color: error ? "error.main" : "text.secondary",
            fontWeight: 600,
          }}
        >
          {label}
          {required ? (
            <Box component="span" aria-hidden sx={{ ml: 0.25 }}>
              *
            </Box>
          ) : null}
        </Typography>
      )}
      <Box id={id} role="group" aria-invalid={error || undefined} aria-describedby={helperId}>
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
