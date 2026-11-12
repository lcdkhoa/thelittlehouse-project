"use client";

import Link from "next/link";
import { Box, Divider, IconButton, ListItemIcon, Menu, MenuItem } from "@mui/material";
import { useState, type ReactNode, type SyntheticEvent } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import { EyeIcon, MoreVertIcon } from "@/components/icons";

export interface RowAction {
  key: string;
  label: string;
  icon: ReactNode;
  onSelect?: () => void;
  href?: string;
  danger?: boolean;
}

export interface RowActionsMenuProps {
  actions: RowAction[];
  viewHref?: string;
  viewLabel: string;
  rowLabel: string;
}

const stopPropagation = (event: SyntheticEvent) => {
  event.stopPropagation();
};

export default function RowActionsMenu({
  actions,
  viewHref,
  viewLabel,
  rowLabel,
}: RowActionsMenuProps) {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const open = Boolean(anchorEl);

  const closeMenu = () => setAnchorEl(null);

  const renderAction = (action: RowAction) => {
    if (action.href) {
      return (
        <MenuItem
          key={action.key}
          component={Link}
          href={action.href}
          onClick={(event) => {
            event.stopPropagation();
            closeMenu();
            action.onSelect?.();
          }}
          onKeyDown={stopPropagation}
          sx={action.danger ? { color: "error.main" } : undefined}
        >
          <ListItemIcon sx={action.danger ? { color: "error.main" } : undefined}>
            {action.icon}
          </ListItemIcon>
          {action.label}
        </MenuItem>
      );
    }

    return (
      <MenuItem
        key={action.key}
        onClick={(event) => {
          event.stopPropagation();
          closeMenu();
          action.onSelect?.();
        }}
        onKeyDown={stopPropagation}
        sx={action.danger ? { color: "error.main" } : undefined}
      >
        <ListItemIcon sx={action.danger ? { color: "error.main" } : undefined}>
          {action.icon}
        </ListItemIcon>
        {action.label}
      </MenuItem>
    );
  };

  const normalActions = actions.filter((action) => !action.danger);
  const dangerActions = actions.filter((action) => action.danger);

  return (
    <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
      {viewHref ? (
        <Box
          component={Link}
          href={viewHref}
          aria-label={viewLabel}
          onClick={stopPropagation}
          onKeyDown={stopPropagation}
          sx={{
            display: { xs: "none", sm: "inline-flex" },
            alignItems: "center",
            color: "text.secondary",
            borderRadius: "var(--lh-radius-sm)",
            "&:hover": { color: "primary.main" },
          }}
        >
          <EyeIcon size={16} />
        </Box>
      ) : null}

      {actions.length > 0 || viewHref ? (
        <>
          <IconButton
            size="small"
            aria-label={`${t("admin.rowActions.more")} ${rowLabel}`}
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={(event) => {
              event.stopPropagation();
              setAnchorEl(event.currentTarget);
            }}
            onKeyDown={stopPropagation}
            sx={{ color: "text.secondary" }}
          >
            <MoreVertIcon size={16} />
          </IconButton>
          <Menu
            anchorEl={anchorEl}
            open={open}
            onClose={closeMenu}
            onClick={stopPropagation}
            onKeyDown={stopPropagation}
            anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
            transformOrigin={{ vertical: "top", horizontal: "right" }}
          >
            {viewHref ? (
              <MenuItem
                component={Link}
                href={viewHref}
                onClick={(event) => {
                  event.stopPropagation();
                  closeMenu();
                }}
                onKeyDown={stopPropagation}
              >
                <ListItemIcon>
                  <EyeIcon size={16} />
                </ListItemIcon>
                {viewLabel}
              </MenuItem>
            ) : null}
            {viewHref && actions.length > 0 ? <Divider /> : null}
            {normalActions.map(renderAction)}
            {normalActions.length > 0 && dangerActions.length > 0 ? <Divider /> : null}
            {dangerActions.map(renderAction)}
          </Menu>
        </>
      ) : null}
    </Box>
  );
}
