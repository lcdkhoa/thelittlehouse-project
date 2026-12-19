"use client";

import { Box, Typography } from "@mui/material";
import type { JSX, MouseEvent, ReactNode } from "react";
import ModernButton from "@/components/ModernButton";
import { CheckIcon, FilterIcon, RestoreIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

export function FilterTrigger({
  count,
  open,
  label,
  onClick,
}: {
  count: number;
  open: boolean;
  label: string;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
}): JSX.Element {
  return (
    <Box
      component="button"
      type="button"
      aria-label={count > 0 ? `${label} ${count}` : label}
      aria-expanded={open}
      aria-haspopup="dialog"
      onClick={onClick}
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 1,
        height: 34,
        px: 1.5,
        border: "1px solid",
        borderColor: open ? "primary.main" : "divider",
        borderRadius: "var(--lh-radius-sm)",
        backgroundColor: open ? "action.hover" : "transparent",
        color: "text.primary",
        cursor: "pointer",
        flexShrink: 0,
        fontFamily: "inherit",
        "&:hover": { borderColor: "primary.main" },
      }}
    >
      <FilterIcon size={16} aria-hidden />
      <Box component="span" sx={{ fontWeight: 600, fontSize: "var(--lh-text-sm)" }}>
        {label}
      </Box>
      {count > 0 && " "}
      {count > 0 && (
        <Box
          component="span"
          sx={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            minWidth: 20,
            height: 20,
            px: 0.5,
            borderRadius: "var(--lh-radius-pill)",
            backgroundColor: "primary.main",
            color: "primary.contrastText",
            fontSize: "var(--lh-text-sm)",
            lineHeight: 1,
          }}
        >
          {count}
        </Box>
      )}
    </Box>
  );
}

export function FilterSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <Box sx={{ "&:not(:last-of-type)": { mb: 2.25 } }}>
      <Typography
        component="p"
        sx={{ fontWeight: 700, fontSize: "var(--lh-text-base)", mb: 1.25, color: "text.primary" }}
      >
        {title}
      </Typography>
      {children}
    </Box>
  );
}

export function FilterChip({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}): JSX.Element {
  return (
    <Box
      component="button"
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.5,
        height: 32,
        px: 1.25,
        border: "1px solid",
        borderColor: selected ? "primary.main" : "divider",
        borderRadius: "var(--lh-radius-sm)",
        backgroundColor: "action.hover",
        color: selected ? "primary.main" : "text.primary",
        fontSize: "var(--lh-text-sm)",
        fontWeight: selected ? 700 : 500,
        cursor: "pointer",
        fontFamily: "inherit",
      }}
    >
      {selected && <CheckIcon size={13} aria-hidden />}
      {children}
    </Box>
  );
}

export function FilterActions({
  onReset,
  onApply,
  resetDisabled,
}: {
  onReset: () => void;
  onApply: () => void;
  resetDisabled: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        mt: 2.5,
      }}
    >
      <ModernButton
        buttonVariant="ghost"
        startIcon={<RestoreIcon size={16} aria-hidden />}
        onClick={onReset}
        disabled={resetDisabled}
      >
        {t("filter.reset")}
      </ModernButton>
      <ModernButton
        buttonVariant="primary"
        startIcon={<CheckIcon size={16} aria-hidden />}
        onClick={onApply}
      >
        {t("filter.apply")}
      </ModernButton>
    </Box>
  );
}
