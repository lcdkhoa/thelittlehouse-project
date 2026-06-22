"use client";

import LanguageIcon from "@mui/icons-material/Language";
import { Box, ButtonBase, Tooltip, Typography, useTheme } from "@mui/material";
import { GA4Event } from "@/components/Analytic/types";
import { logGA4Event } from "@/components/Analytic/utils";
import { useLocale, type Locale } from "@/contexts/LocaleContext";

const LOCALES: { value: Locale; label: string; full: string }[] = [
  { value: "en", label: "EN", full: "English" },
  { value: "vi", label: "VI", full: "Tiếng Việt" },
];

interface LanguageSwitcherProps {
  /** "compact" = pill toggle, "full" = labeled buttons */
  variant?: "compact" | "full";
}

export default function LanguageSwitcher({ variant = "compact" }: LanguageSwitcherProps) {
  const theme = useTheme();
  const { locale, setLocale } = useLocale();

  return (
    <Box
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.5,
        border: (theme) => `1px solid ${theme.palette.mode === "light" ? "#DDE4F5" : "#30363D"}`,
        borderRadius: "999px",
        p: "3px",
        background: (theme) =>
          theme.palette.mode === "light" ? "rgba(240,244,255,0.8)" : "rgba(22,27,34,0.8)",
        backdropFilter: "blur(8px)",
      }}
    >
      {variant === "full" && (
        <Box sx={{ display: "flex", alignItems: "center", px: 1, gap: 0.5 }}>
          <LanguageIcon sx={{ fontSize: 14, opacity: 0.5 }} />
          <Typography variant="caption" sx={{ opacity: 0.5, fontSize: "0.6875rem" }}>
            Lang:
          </Typography>
        </Box>
      )}

      {LOCALES.map(({ value, label, full }) => {
        const isActive = locale === value;
        return (
          <Tooltip key={value} title={full} placement="bottom" arrow>
            <ButtonBase
              onClick={() => {
                setLocale(value);
                logGA4Event(GA4Event.LANGUAGE_SWITCH, { locale: value });
              }}
              aria-label={`Switch to ${full}`}
              aria-pressed={isActive}
              sx={{
                borderRadius: "999px",
                px: 1.5,
                py: 0.5,
                minWidth: 36,
                fontSize: "0.7rem",
                fontWeight: 700,
                letterSpacing: "0.08em",
                fontFamily: "var(--font-montserrat, 'Montserrat', sans-serif)",
                transition: "all 0.2s ease",
                color: isActive ? "primary.contrastText" : "text.secondary",
                background: isActive
                  ? "linear-gradient(135deg, #4F46E5 0%, #4338CA 100%)"
                  : "transparent",
                boxShadow: isActive ? "0 2px 8px rgba(79,70,229,0.35)" : "none",
                "&:hover": {
                  color: isActive ? "primary.contrastText" : (theme.palette.mode === "light" ? "#4F46E5" : "#A5B4FC"),
                  background: isActive
                    ? "linear-gradient(135deg, #4F46E5 0%, #4338CA 100%)"
                    : "rgba(79,70,229,0.08)",
                },
              }}
            >
              {label}
            </ButtonBase>
          </Tooltip>
        );
      })}
    </Box>
  );
}
