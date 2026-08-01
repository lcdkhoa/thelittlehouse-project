"use client";

import { useId, useState, type MouseEvent, type ReactNode } from "react";
import { ListItemIcon, Menu, MenuItem, type SxProps, type Theme } from "@mui/material";
import ModernButton, { type ModernButtonVariant } from "@/components/ModernButton";
import { ChevronIcon, LockIcon, UploadIcon } from "@/components/icons";

export type ModernImportOption = {
  id: string;
  label: ReactNode;
  onClick: () => void;
  /** Leading icon when the option is unlocked. */
  icon?: ReactNode;
  /** Show a lock icon and keep the item clickable (e.g. open upgrade). */
  locked?: boolean;
  disabled?: boolean;
};

export type ModernImportButtonProps = {
  /** Visible label on the trigger button (e.g. "Import" / "Nhập"). */
  label: ReactNode;
  /** Menu entries — Word, JSON, bank, etc. Parent owns the handlers. */
  options: ModernImportOption[];
  disabled?: boolean;
  /** Visual intent. Defaults to "secondary" (outlined pine). */
  buttonVariant?: ModernButtonVariant;
  startIcon?: ReactNode;
  sx?: SxProps<Theme>;
  "aria-label"?: string;
};

/**
 * ModernImportButton — one outlined trigger that opens a menu of import
 * sources. Call sites pass an `options` array (docx / JSON / question bank…)
 * instead of rendering separate Import buttons side by side.
 */
export default function ModernImportButton({
  label,
  options,
  disabled = false,
  buttonVariant = "secondary",
  startIcon,
  sx,
  "aria-label": ariaLabel,
}: ModernImportButtonProps) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const menuId = useId();
  const open = Boolean(anchorEl);

  const handleOpen = (event: MouseEvent<HTMLButtonElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => setAnchorEl(null);

  return (
    <>
      <ModernButton
        buttonVariant={buttonVariant}
        startIcon={startIcon ?? <UploadIcon size={18} />}
        endIcon={<ChevronIcon size={18} />}
        disabled={disabled || options.length === 0}
        onClick={handleOpen}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open ? "true" : undefined}
        aria-controls={open ? menuId : undefined}
        sx={sx}
      >
        {label}
      </ModernButton>
      <Menu
        id={menuId}
        anchorEl={anchorEl}
        open={open}
        onClose={handleClose}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          paper: {
            sx: (theme) => {
              const p = (theme.vars || theme).palette;
              return {
                mt: 0.5,
                minWidth: 220,
                borderRadius: 1,
                border: `1px solid ${p.divider}`,
              };
            },
          },
        }}
      >
        {options.map((opt) => {
          const leading = opt.locked ? <LockIcon size={18} /> : opt.icon;
          return (
            <MenuItem
              key={opt.id}
              disabled={opt.disabled}
              onClick={() => {
                handleClose();
                opt.onClick();
              }}
            >
              {leading ? (
                <ListItemIcon sx={{ minWidth: 32, color: "inherit" }}>{leading}</ListItemIcon>
              ) : null}
              {opt.label}
            </MenuItem>
          );
        })}
      </Menu>
    </>
  );
}
