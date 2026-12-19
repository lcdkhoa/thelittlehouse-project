"use client";

import { useState } from "react";
import { Button, IconButton, Tooltip, type SxProps, type Theme } from "@mui/material";
import { CheckIcon, CopyIcon } from "@/components/icons";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";

interface ModernCopyButtonProps {
  value: string;
  tooltipText?: string;
  successMessage?: string;
  className?: string;
  size?: "small" | "medium" | "large";
  sx?: SxProps<Theme>;
  /** Optional visible text — renders an outlined Button instead of the icon button. */
  label?: string;
}

export default function ModernCopyButton({
  value,
  tooltipText,
  successMessage,
  className,
  size = "small",
  sx,
  label,
}: ModernCopyButtonProps) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      snackbar.success(successMessage || t("common.copied"));
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy text: ", err);
      snackbar.error(t("common.copyFailed"));
    }
  };

  if (label) {
    return (
      <Button
        onClick={handleCopy}
        variant="outlined"
        size="small"
        className={className}
        startIcon={copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
        sx={{
          borderRadius: "var(--lh-radius-sm)",
          textTransform: "none",
          fontWeight: 600,
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </Button>
    );
  }

  return (
    <Tooltip title={copied ? t("common.copied") : tooltipText || t("common.copy")} placement="top">
      <IconButton
        onClick={handleCopy}
        aria-label={tooltipText || t("common.copy")}
        className={className}
        size={size}
        sx={{
          color: copied ? "success.main" : "text.secondary",
          "&:hover": {
            color: copied ? "success.dark" : "primary.main",
            backgroundColor: "action.hover",
          },
          transition: "all 0.2s",
          ...sx,
        }}
      >
        {copied ? (
          <CheckIcon size={20} data-testid="check-icon" />
        ) : (
          <CopyIcon size={20} data-testid="copy-icon" />
        )}
      </IconButton>
    </Tooltip>
  );
}
