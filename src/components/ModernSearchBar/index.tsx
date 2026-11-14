"use client";

import { SearchIcon, XIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { Box, IconButton } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useEffect, useRef, useState } from "react";

export interface ModernSearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  placeholder?: string;
  "aria-label": string;
  id: string;
  shortcut?: boolean;
  width?: number;
  expandedWidth?: number;
  autoFocus?: boolean;
}

export default function ModernSearchBar({
  value,
  onChange,
  onClear,
  onKeyDown,
  placeholder,
  "aria-label": ariaLabel,
  id,
  shortcut = true,
  width = 240,
  expandedWidth = 320,
  autoFocus,
}: ModernSearchBarProps): React.JSX.Element {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const expanded = focused || value.length > 0;

  const clear = () => {
    if (onClear) {
      onClear();
    } else {
      onChange("");
    }
    inputRef.current?.focus();
  };

  const handleKeyDown: React.KeyboardEventHandler<HTMLInputElement> = (event) => {
    if (event.key === "Escape" && value.length > 0) {
      clear();
      event.stopPropagation();
    }
    onKeyDown?.(event);
  };

  useEffect(() => {
    if (!shortcut) {
      return;
    }

    const handleDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest("input, textarea, select, [contenteditable]") !== null)
      ) {
        return;
      }

      event.preventDefault();
      inputRef.current?.focus();
    };

    document.addEventListener("keydown", handleDocumentKeyDown);
    return () => document.removeEventListener("keydown", handleDocumentKeyDown);
  }, [shortcut]);

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: "6px",
        height: 34,
        px: "10px",
        boxSizing: "border-box",
        border: "1px solid",
        borderColor: "divider",
        borderRadius: "var(--lh-radius-sm)",
        backgroundColor: "action.hover",
        transition: "width .28s, background-color .2s, border-color .2s, box-shadow .2s",
        width: {
          xs: "100%",
          sm: expanded ? expandedWidth : width,
        },
        "&:hover, &:focus-within": {
          backgroundColor: "background.paper",
        },
        "&:focus-within": {
          borderColor: "primary.main",
          boxShadow: (theme) => `0 0 0 3px ${alpha(theme.palette.primary.main, 0.16)}`,
        },
        "@media (prefers-reduced-motion: reduce)": {
          transition: "none",
        },
      }}
    >
      <Box
        aria-hidden
        sx={{
          display: "flex",
          flexShrink: 0,
          color: focused ? "primary.main" : "text.disabled",
        }}
      >
        <SearchIcon size={18} />
      </Box>
      <Box
        component="input"
        ref={inputRef}
        id={id}
        role="searchbox"
        type="text"
        aria-label={ariaLabel}
        placeholder={placeholder}
        autoComplete="off"
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => onChange((event.target as HTMLInputElement).value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={handleKeyDown}
        sx={{
          flex: 1,
          minWidth: 0,
          border: 0,
          outline: 0,
          padding: 0,
          margin: 0,
          backgroundColor: "transparent",
          color: "text.primary",
          fontFamily: "inherit",
          fontSize: "var(--lh-text-sm)",
          lineHeight: 1.4,
          "&::placeholder": {
            color: "text.disabled",
            opacity: 1,
          },
        }}
      />
      {value.length > 0 ? (
        <IconButton
          type="button"
          aria-label={t("editor.textField.clearSearch")}
          size="small"
          onClick={clear}
          sx={{
            width: 20,
            height: 20,
            padding: 0,
            color: "text.disabled",
          }}
        >
          <XIcon size={14} />
        </IconButton>
      ) : shortcut && !focused ? (
        <Box
          component="kbd"
          aria-hidden
          sx={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            width: 18,
            height: 18,
            border: "1px solid",
            borderColor: "divider",
            borderBottomWidth: 2,
            borderRadius: "var(--lh-radius-xs)",
            color: "text.disabled",
            fontFamily: "inherit",
            fontSize: "var(--lh-text-sm)",
            lineHeight: 1,
          }}
        >
          /
        </Box>
      ) : null}
    </Box>
  );
}
