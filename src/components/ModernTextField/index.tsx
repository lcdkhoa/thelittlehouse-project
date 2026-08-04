"use client";

import {
  Close as CloseIcon,
  Search as SearchIcon,
  VisibilityOffOutlined,
  VisibilityOutlined,
} from "@mui/icons-material";
import {
  Box,
  IconButton,
  InputAdornment,
  TextField,
  Typography,
  type TextFieldProps,
} from "@mui/material";
import { useId, useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";

export type ModernTextFieldKind = "text" | "textarea" | "password" | "search";

/** Where the label sits relative to the input. */
export type ModernTextFieldLabelPlacement = "floating" | "above";

export interface ModernTextFieldProps extends Omit<TextFieldProps, "variant"> {
  /** Purpose preset. Default "text". */
  kind?: ModernTextFieldKind;
  /** Textarea resize behavior (kind="textarea"). Default "vertical". */
  resize?: "none" | "vertical" | "horizontal" | "both";
  /** kind="search": shows a clear (×) button when there is a value. */
  onClear?: () => void;
  variant?: TextFieldProps["variant"];
  /**
   * "floating" (default) — MUI's notched label, unchanged everywhere in the app.
   * "above" — a static caption label above the box (the auth split-panel look).
   */
  labelPlacement?: ModernTextFieldLabelPlacement;
}

/**
 * ModernTextField — the shared text input. A thin, drop-in wrapper over MUI
 * `TextField` (all `TextFieldProps` pass through, incl. `select`, `error`,
 * `helperText`), defaulting to the Lumen `outlined` look. `kind` adds the
 * patterns MUI doesn't give out of the box:
 *   - `textarea` — multiline + manual resize (default vertical)
 *   - `password` — built-in show/hide toggle
 *   - `search`   — leading search icon + optional clear button (`onClear`)
 *
 * `labelPlacement="above"` renders the label as a static caption instead of
 * MUI's notched label. It stays an opt-in variant: the default is unchanged, so
 * every existing form keeps the floating label. The label is still tied to the
 * input by `htmlFor`/`id` (auto-generated when the caller doesn't pass an `id`),
 * so `getByLabelText` and screen readers behave exactly as before.
 */
export default function ModernTextField({
  kind = "text",
  resize = "vertical",
  onClear,
  variant = "outlined",
  labelPlacement = "floating",
  sx,
  slotProps,
  ...props
}: ModernTextFieldProps) {
  const { t } = useTranslation();
  const [showPassword, setShowPassword] = useState(false);
  const generatedId = useId();

  // "above" mode: strip `label` off the TextField (else MUI notches a second
  // one) and guarantee an id, because the caption label needs an htmlFor target.
  const above = labelPlacement === "above" && props.label != null && props.label !== "";
  const captionLabel = props.label;
  const fieldId = props.id ?? (above ? generatedId : undefined);
  const fieldProps = above ? { ...props, id: fieldId, label: undefined } : props;

  const withLabelAbove = (field: React.ReactElement) =>
    above ? (
      <Box sx={{ width: props.fullWidth ? "100%" : undefined }}>
        <Typography
          component="label"
          htmlFor={fieldId}
          variant="caption"
          sx={{
            display: "block",
            mb: 0.75,
            fontWeight: 500,
            color: props.error ? "error.main" : "text.secondary",
          }}
        >
          {captionLabel}
          {props.required ? (
            <Box component="span" aria-hidden sx={{ ml: 0.25, color: "error.main" }}>
              *
            </Box>
          ) : null}
        </Typography>
        {field}
      </Box>
    ) : (
      field
    );

  if (kind === "textarea") {
    return withLabelAbove(
      <TextField
        {...fieldProps}
        variant={variant}
        multiline
        slotProps={slotProps}
        sx={[{ "& textarea": { resize } }, ...(Array.isArray(sx) ? sx : [sx])]}
      />,
    );
  }

  if (kind === "password") {
    return withLabelAbove(
      <TextField
        {...fieldProps}
        variant={variant}
        type={showPassword ? "text" : "password"}
        sx={sx}
        slotProps={{
          ...slotProps,
          input: {
            ...(slotProps?.input as object),
            endAdornment: (
              <InputAdornment position="end">
                <IconButton
                  aria-label={t("editor.textField.togglePassword")}
                  edge="end"
                  size="small"
                  onClick={() => setShowPassword((s) => !s)}
                >
                  {showPassword ? (
                    <VisibilityOffOutlined fontSize="small" />
                  ) : (
                    <VisibilityOutlined fontSize="small" />
                  )}
                </IconButton>
              </InputAdornment>
            ),
          },
        }}
      />,
    );
  }

  if (kind === "search") {
    const hasValue = typeof props.value === "string" && props.value.length > 0;
    return withLabelAbove(
      <TextField
        {...fieldProps}
        variant={variant}
        type="text"
        sx={sx}
        slotProps={{
          ...slotProps,
          input: {
            ...(slotProps?.input as object),
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
            endAdornment:
              onClear && hasValue ? (
                <InputAdornment position="end">
                  <IconButton
                    aria-label={t("editor.textField.clearSearch")}
                    edge="end"
                    size="small"
                    onClick={onClear}
                  >
                    <CloseIcon fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
          },
        }}
      />,
    );
  }

  return withLabelAbove(
    <TextField {...fieldProps} variant={variant} sx={sx} slotProps={slotProps} />,
  );
}
