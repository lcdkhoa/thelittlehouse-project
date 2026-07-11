import { Typography, type TypographyProps } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";

/**
 * ModernText — a thin drop-in for MUI `Typography` whose only difference is a
 * default `white-space: pre-line`, so authored newlines in i18n strings
 * (`t("...")` values containing `\n`) render as line breaks instead of being
 * collapsed to a single space by HTML.
 *
 * It does NOT do translation — pass the already-resolved string as children
 * (`<ModernText>{t("key")}</ModernText>`); the `t()` call stays at the call
 * site (server `getT()` or client `useTranslation()`), which is why this stays
 * a directive-free component usable in both Server and Client Components.
 *
 * The API is identical to `Typography` — every prop is forwarded. `pre-line`
 * behaves exactly like `normal` for single-line text (both collapse runs of
 * whitespace), so it is safe as a blanket default. The one exception is
 * `noWrap`: it needs `white-space: nowrap` for its ellipsis truncation, so we
 * skip the `pre-line` default whenever `noWrap` is set.
 */
export default function ModernText({ sx, noWrap, ...props }: TypographyProps) {
  const sxList = Array.isArray(sx) ? sx : [sx];
  return (
    <Typography
      noWrap={noWrap}
      sx={[!noWrap && { whiteSpace: "pre-line" }, ...sxList] as SxProps<Theme>}
      {...props}
    />
  );
}
