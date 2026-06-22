"use client";

import {
  Close as CloseIcon,
  Search as SearchIcon,
  VisibilityOffOutlined,
  VisibilityOutlined,
} from "@mui/icons-material";
import { IconButton, InputAdornment, TextField, type TextFieldProps } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";

export type ModernTextFieldKind = "text" | "textarea" | "password" | "search";

export interface ModernTextFieldProps extends Omit<TextFieldProps, "variant"> {
  /** Purpose preset. Default "text". */
  kind?: ModernTextFieldKind;
  /** Textarea resize behavior (kind="textarea"). Default "vertical". */
  resize?: "none" | "vertical" | "horizontal" | "both";
  /** kind="search": shows a clear (×) button when there is a value. */
  onClear?: () => void;
  variant?: TextFieldProps["variant"];
}

/**
 * ModernTextField — the shared text input. A thin, drop-in wrapper over MUI
 * `TextField` (all `TextFieldProps` pass through, incl. `select`, `error`,
 * `helperText`), defaulting to the Lumen `outlined` look. `kind` adds the
 * patterns MUI doesn't give out of the box:
 *   - `textarea` — multiline + manual resize (default vertical)
 *   - `password` — built-in show/hide toggle
 *   - `search`   — leading search icon + optional clear button (`onClear`)
 */
export default function ModernTextField({
  kind = "text",
  resize = "vertical",
  onClear,
  variant = "outlined",
  sx,
  slotProps,
  ...props
}: ModernTextFieldProps) {
  const { t } = useTranslation();
  const [showPassword, setShowPassword] = useState(false);

  if (kind === "textarea") {
    return (
      <TextField
        {...props}
        variant={variant}
        multiline
        slotProps={slotProps}
        sx={[{ "& textarea": { resize } }, ...(Array.isArray(sx) ? sx : [sx])]}
      />
    );
  }

  if (kind === "password") {
    return (
      <TextField
        {...props}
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
      />
    );
  }

  if (kind === "search") {
    const hasValue = typeof props.value === "string" && props.value.length > 0;
    return (
      <TextField
        {...props}
        variant={variant}
        type="search"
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
      />
    );
  }

  return <TextField {...props} variant={variant} sx={sx} slotProps={slotProps} />;
}
