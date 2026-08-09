"use client";

import {
  IconButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
  Tooltip,
} from "@mui/material";
import Link from "next/link";
import { useState } from "react";
import { useBrand } from "@/brands/BrandContext";
import { BookOpenIcon, ChatIcon, HelpIcon, PublishIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { utilityControlBoxSx } from "./UtilityControls";

/**
 * Popover "?" trong cụm tiện ích phải (spec §3.4 — giống Coursera, không chiếm
 * chỗ nav). Ba mục trỏ tới thứ ĐÃ tồn tại: `/help`, nhóm `getStarted`
 * (`src/app/help/content/getStarted.mdx`), và kênh nhắn tin của brand.
 *
 * Mục thứ ba chỉ render khi brand khai `support.messengerUrl` — owner chốt
 * 2026-08-09 dùng Messenger nhưng URL để sau, nên không brand nào khai và mục
 * này hiện đang ẩn. Menu không được chứa mục dẫn tới hư không.
 *
 * Dùng MUI `Menu` (không phải panel tự dựng như mega-menu): nó đã lo Escape,
 * click-ra-ngoài và focus. Vì `Menu` là modal, mở popover này trong lúc mega-menu
 * đang mở sẽ đóng mega trước — hai thứ không bao giờ mở cùng lúc.
 */
export default function HeaderHelpMenu() {
  const { t } = useTranslation();
  const brand = useBrand();
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const close = () => setAnchor(null);
  const messengerUrl = brand.support?.messengerUrl;

  return (
    <>
      <Tooltip title={t("header.help")}>
        <IconButton
          size="small"
          aria-label={t("header.help")}
          aria-expanded={Boolean(anchor)}
          onClick={(e) => setAnchor(e.currentTarget)}
          sx={{
            ...utilityControlBoxSx,
            color: "text.secondary",
            "&:hover": { color: "primary.main", borderColor: "primary.main" },
          }}
        >
          <HelpIcon size={20} />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={close}>
        <ListSubheader disableSticky sx={{ bgcolor: "transparent", lineHeight: 2.2 }}>
          {t("header.helpTitle")}
        </ListSubheader>
        <MenuItem component={Link} href="/help" onClick={close}>
          <ListItemIcon>
            <BookOpenIcon size={18} />
          </ListItemIcon>
          <ListItemText>{t("header.helpCenter")}</ListItemText>
        </MenuItem>
        <MenuItem component={Link} href="/help/getStarted" onClick={close}>
          <ListItemIcon>
            <PublishIcon size={18} />
          </ListItemIcon>
          <ListItemText>{t("header.quickStart")}</ListItemText>
        </MenuItem>
        {messengerUrl ? (
          <MenuItem
            component="a"
            href={messengerUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={close}
          >
            <ListItemIcon>
              <ChatIcon size={18} />
            </ListItemIcon>
            <ListItemText>{t("header.contactSupport")}</ListItemText>
          </MenuItem>
        ) : null}
      </Menu>
    </>
  );
}
