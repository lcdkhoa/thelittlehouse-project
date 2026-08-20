"use client";

import { EyeIcon, EyeOffIcon, SearchIcon, XIcon } from "@/components/icons";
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
import ModernHelpTooltip from "@/components/ModernHelpTooltip";

export type ModernTextFieldKind = "text" | "textarea" | "password" | "search";

/** Where the label sits relative to the input. */
export type ModernTextFieldLabelPlacement = "floating" | "above";

/**
 * Shape of the static label when `labelPlacement="above"`.
 *  - "field"   — `subtitle2` 14px/600 on `text.primary`: the skin's field-label
 *                step. This is the default, and it is what the authoring drawers
 *                use (Đ-7 migrated 49 `FieldLabel` call sites onto it).
 *  - "compact" — 13px/500 on `text.secondary`: the auth split-panel look (D-328).
 *                `AuthTextField` passes this so that surface does not move.
 */
export type ModernTextFieldLabelVariant = "field" | "compact";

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
   * "above" — a static label above the box, tied to the input by `htmlFor`.
   */
  labelPlacement?: ModernTextFieldLabelPlacement;
  /**
   * Explanatory tooltip sitting beside the static label. Only meaningful with
   * `labelPlacement="above"` — with a notched label there is no static label for
   * it to stand next to. Replaces `FieldLabel`'s `hint` prop (Đ-7): it cannot
   * fold into `helperText`, because that channel belongs to tier 1 of the
   * form-error model (D-317/D-318) and would fight the error message.
   */
  hint?: string;
  /** Shape of the static label. Defaults to "field". See the type's docs. */
  labelVariant?: ModernTextFieldLabelVariant;
  /** Action sitting on the right side of the static label row (labelPlacement="above"). */
  headerAction?: React.ReactNode;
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
 * `labelPlacement="above"` renders the label as a static label instead of MUI's
 * notched label. It stays an opt-in variant: the default is unchanged, so every
 * existing form keeps the floating label. The label is still tied to the input
 * by `htmlFor`/`id` (auto-generated when the caller doesn't pass an `id`), so
 * `getByLabelText` and screen readers behave exactly as before. `labelVariant`
 * picks its shape and `hint` adds a tooltip beside it — together these replace
 * the deleted `FieldLabel` (Đ-7).
 */
export default function ModernTextField({
  kind = "text",
  resize = "vertical",
  onClear,
  variant = "outlined",
  labelPlacement = "floating",
  // Destructured (not left in `...props`) on purpose: these must NOT reach the
  // DOM <input>, or React warns about unknown attributes.
  hint,
  labelVariant = "field",
  headerAction,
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
  const baseProps = above ? { ...props, id: fieldId, label: undefined } : props;

  // `aria-label` / `aria-labelledby` must land on the `<input>`, not on the root
  // FormControl `<div>` — MUI forwards unrecognised DOM props to the root, so
  // passing them straight through named a DIV and left the field anonymous
  // (measured: `getByLabelText` returned the div). MUI 9's slot for the real
  // input element is `htmlInput`. Caller-supplied `slotProps.htmlInput` wins, so
  // an explicit override still works.
  const { "aria-label": ariaLabel, "aria-labelledby": ariaLabelledBy, ...restProps } = baseProps;
  const fieldProps = restProps;

  // `select` renders the combobox as a `<div role="combobox">`, so a `<label
  // htmlFor>` pointing at it is inert — and worse, it makes `getByLabelText`
  // throw "non-labellable" (measured). The one thing that works, of the two
  // probed, is `slotProps.select.labelId`, which MUI turns into
  // `aria-labelledby`; `slotProps.select["aria-labelledby"]` is ignored.
  const isSelect = Boolean(props.select);
  const labelId = above && isSelect ? `${fieldId}-label` : undefined;

  const ariaSlot =
    ariaLabel != null || ariaLabelledBy != null
      ? {
          htmlInput: {
            ...(ariaLabel != null ? { "aria-label": ariaLabel } : null),
            ...(ariaLabelledBy != null ? { "aria-labelledby": ariaLabelledBy } : null),
            ...((slotProps?.htmlInput as object) ?? null),
          },
        }
      : null;
  const selectSlot = labelId
    ? { select: { labelId, ...((slotProps?.select as object) ?? null) } }
    : null;
  const mergedSlotProps =
    ariaSlot || selectSlot ? { ...slotProps, ...ariaSlot, ...selectSlot } : slotProps;

  const compact = labelVariant === "compact";
  const withLabelAbove = (field: React.ReactElement) =>
    above ? (
      <Box sx={{ width: props.fullWidth ? "100%" : undefined }}>
        {/* `mb` lives on this row, not on the Typography: with a tooltip beside
            the label the two would otherwise sit on different baselines. */}
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: headerAction ? "space-between" : "flex-start",
            gap: 0.5,
            mb: 0.75,
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
            <Typography
              // Cho `select`: `<span id>` + `slotProps.select.labelId`. Giữ
              // `component="label" htmlFor` sẽ trỏ vào một div ⇒ vô hiệu, và làm
              // getByLabelText ném lỗi thay vì tìm được ô.
              component={isSelect ? "span" : "label"}
              {...(isSelect ? { id: labelId } : { htmlFor: fieldId })}
              variant={compact ? "caption" : "subtitle2"}
              sx={{
                display: "block",
                ...(compact ? { fontWeight: 500 } : null),
                color: props.error ? "error.main" : compact ? "text.secondary" : "text.primary",
              }}
            >
              {captionLabel}
              {props.required ? (
                <Box component="span" aria-hidden sx={{ ml: 0.25, color: "error.main" }}>
                  *
                </Box>
              ) : null}
            </Typography>
            {hint ? (
              <ModernHelpTooltip
                title={hint}
                variant="info"
                bare
                // NOT the bare field name (which is what the deleted FieldLabel:135
                // did): now that the input really carries that name, reusing it here
                // gives two elements the same accessible name — a screen reader
                // announces "Slug, edit" then "Slug, button", and getByLabelText
                // matches both. Measured: it broke two tests before this changed.
                ariaLabel={
                  typeof captionLabel === "string"
                    ? t("common.moreInfoAbout", { field: captionLabel })
                    : undefined
                }
              />
            ) : null}
          </Box>
          {headerAction}
        </Box>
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
        slotProps={mergedSlotProps}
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
          ...mergedSlotProps,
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
                  {showPassword ? <EyeOffIcon size={20} /> : <EyeIcon size={20} />}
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
          ...mergedSlotProps,
          input: {
            ...(slotProps?.input as object),
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon size={20} />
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
                    <XIcon size={20} />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
          },
        }}
      />,
    );
  }

  return withLabelAbove(
    <TextField {...fieldProps} variant={variant} sx={sx} slotProps={mergedSlotProps} />,
  );
}
