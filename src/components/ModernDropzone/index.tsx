"use client";

import { Box, CircularProgress, Typography } from "@mui/material";
import { useRef, useState, type ReactNode } from "react";
import { UploadIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

export interface ModernDropzoneProps {
  /** Called with the picked/dropped files (from the input or a drag-drop). */
  onFiles: (files: FileList | null) => void;
  disabled?: boolean;
  /** Allow multiple files. Default true. */
  multiple?: boolean;
  /** `accept` attribute forwarded to the file input. */
  accept?: string;
  /** Main call-to-action text (already localized by the caller). */
  label?: ReactNode;
  /** Secondary hint under the label (e.g. limits). */
  hint?: ReactNode;
  /** Show a spinner + block interaction while an upload is in flight. */
  busy?: boolean;
}

/**
 * ModernDropzone — a shared dashed upload zone (Playful-Editorial §6). Click to
 * browse OR drag-and-drop; the border tints pine on drag-over. Presentational
 * and reusable: it does NOT own the file list — the parent renders file chips.
 * All copy comes in via `label`/`hint` props so i18n stays with the caller.
 */
export default function ModernDropzone({
  onFiles,
  disabled = false,
  multiple = true,
  accept,
  label,
  hint,
  busy = false,
}: ModernDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const { t } = useTranslation();
  const inert = disabled || busy;

  return (
    <Box>
      <Box
        component="button"
        type="button"
        data-dropzone
        disabled={inert}
        onClick={() => {
          // A native <button disabled> never dispatches a click event at all
          // (browsers — and jsdom — suppress it before any handler runs), so
          // `inert` is always false whenever this actually fires. The guard is
          // defense-in-depth only; its false side is unreachable via real
          // interaction and can't be exercised in a test.
          /* v8 ignore next */
          if (!inert) inputRef.current?.click();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!inert) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!inert) onFiles(e.dataTransfer.files);
        }}
        sx={(theme) => {
          const p = (theme.vars || theme).palette;
          return {
            width: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 0.75,
            px: 2,
            py: 3,
            border: "1.5px dashed",
            borderColor: dragging ? p.primary.main : p.divider,
            borderRadius: "var(--lh-radius-md)",
            bgcolor: dragging ? `rgba(${p.primary.mainChannel} / 0.06)` : "transparent",
            color: "text.secondary",
            cursor: inert ? "default" : "pointer",
            font: "inherit",
            textAlign: "center",
            transition: "border-color 0.15s ease, background-color 0.15s ease",
            "&:hover": inert ? undefined : { borderColor: p.primary.main, bgcolor: p.action.hover },
          };
        }}
      >
        {busy ? (
          <CircularProgress size={22} aria-label={t("common.processing")} />
        ) : (
          <UploadIcon size={22} sx={{ color: "primary.main" }} />
        )}
        {label ? (
          <Typography variant="body2" sx={{ fontWeight: 600, color: "text.primary" }}>
            {label}
          </Typography>
        ) : null}
        {hint ? (
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            {hint}
          </Typography>
        ) : null}
      </Box>
      <input
        ref={inputRef}
        type="file"
        multiple={multiple}
        accept={accept}
        hidden
        disabled={inert}
        onChange={(e) => {
          onFiles(e.target.files);
          // Clear so re-picking the same file still fires onChange.
          e.currentTarget.value = "";
        }}
      />
    </Box>
  );
}
