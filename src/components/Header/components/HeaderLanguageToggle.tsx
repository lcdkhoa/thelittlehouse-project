/**
 * HeaderLanguageToggle — compact VI/EN segmented switch for the site header.
 * Writes the locale cookie (via LocaleContext) and refreshes Server Components.
 */
"use client";

import { Box, Tooltip } from "@mui/material";
import { useTheme as useMuiTheme } from "@mui/material/styles";
import { useLocale } from "@/contexts/LocaleContext";
import { LOCALES } from "@/i18n/config";

export default function HeaderLanguageToggle() {
  const { locale, setLocale, t } = useLocale();
  const border = useMuiTheme().palette.divider;

  return (
    <Tooltip title={t("header.language")}>
      <Box
        role="group"
        aria-label={t("header.language")}
        sx={{
          display: "inline-flex",
          alignItems: "center",
          height: 36,
          p: "3px",
          gap: "2px",
          borderRadius: "var(--lh-radius-xs)",
          border: `1px solid ${border}`,
        }}
      >
        {LOCALES.map((l) => {
          const active = locale === l;
          return (
            <Box
              key={l}
              component="button"
              type="button"
              aria-pressed={active}
              onClick={() => {
                if (!active) setLocale(l);
              }}
              sx={{
                cursor: "pointer",
                border: 0,
                borderRadius: "var(--lh-radius-xs)",
                px: 1,
                minWidth: 30,
                height: "100%",
                fontFamily: "var(--font-mono)",
                fontSize: "0.7rem",
                fontWeight: 700,
                letterSpacing: "0.04em",
                color: active ? "primary.contrastText" : "text.secondary",
                backgroundColor: active ? "primary.main" : "transparent",
                transition: "all 0.2s ease",
                "&:hover": active ? undefined : { color: "primary.main" },
              }}
            >
              {l.toUpperCase()}
            </Box>
          );
        })}
      </Box>
    </Tooltip>
  );
}
