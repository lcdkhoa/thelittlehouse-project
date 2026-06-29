"use client";

import { CloseRounded } from "@mui/icons-material";
import { Box, IconButton, ListItemButton, Tooltip, Typography } from "@mui/material";
import { formatDistanceToNow } from "date-fns";
import { vi } from "date-fns/locale";
import { useLocale } from "@/contexts/LocaleContext";

/** Client-side shape of an inbox notification (the JSON-serialized `InboxItem`
 *  from `/api/notifications`). Shared by the header bell and the account inbox. */
export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  ctaUrl: string | null;
  publishAt: string;
  read: boolean;
}

interface NotificationListItemProps {
  item: NotificationItem;
  onClick: () => void;
  /** When provided, renders a dismiss (×) affordance that hides the item. */
  onDismiss?: () => void;
  /** Clamp the body to two lines (compact dropdown). Defaults to true. */
  clampBody?: boolean;
}

/**
 * One notification row — the unread dot, title, body and relative time. Extracted
 * so the header bell dropdown and the full `/notification` inbox render
 * the exact same item (reuse over duplication). Relative time is localized off
 * the active locale.
 */
export default function NotificationListItem({
  item,
  onClick,
  onDismiss,
  clampBody = true,
}: NotificationListItemProps) {
  const { locale, t } = useLocale();

  return (
    <ListItemButton
      onClick={onClick}
      sx={{
        alignItems: "flex-start",
        gap: 1,
        py: 1.25,
        backgroundColor: item.read ? "transparent" : "action.hover",
      }}
    >
      <Box
        sx={{
          mt: 0.75,
          width: 8,
          height: 8,
          borderRadius: "50%",
          flexShrink: 0,
          backgroundColor: item.read ? "transparent" : "primary.main",
        }}
      />
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: item.read ? 400 : 600, lineHeight: 1.35 }}>
          {item.title}
        </Typography>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={
            clampBody
              ? {
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }
              : undefined
          }
        >
          {item.body}
        </Typography>
        <Typography variant="caption" color="text.disabled">
          {formatDistanceToNow(new Date(item.publishAt), {
            addSuffix: true,
            locale: locale === "vi" ? vi : undefined,
          })}
        </Typography>
      </Box>
      {onDismiss ? (
        <Tooltip title={t("notifications.dismiss")}>
          <IconButton
            size="small"
            aria-label={t("notifications.dismiss")}
            onClick={(e) => {
              e.stopPropagation();
              onDismiss();
            }}
            sx={{ mt: -0.25, color: "text.disabled", "&:hover": { color: "text.secondary" } }}
          >
            <CloseRounded sx={{ fontSize: 16 }} />
          </IconButton>
        </Tooltip>
      ) : null}
    </ListItemButton>
  );
}
