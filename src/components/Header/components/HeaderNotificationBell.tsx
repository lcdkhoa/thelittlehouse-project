"use client";

import { DoneAll, NotificationsNoneOutlined, NotificationsOutlined } from "@mui/icons-material";
import {
  Badge,
  Box,
  Button,
  CircularProgress,
  Divider,
  IconButton,
  ListItemButton,
  Menu,
  Tooltip,
  Typography,
} from "@mui/material";
import { formatDistanceToNow } from "date-fns";
import { useRouter } from "nextjs-toploader/app";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { getSupabaseBrowser } from "@/lib/supabase-browser";

interface InboxItem {
  id: string;
  type: string;
  title: string;
  body: string;
  ctaUrl: string | null;
  publishAt: string;
  read: boolean;
}

// Realtime (Supabase) pushes inbox changes instantly. Polling stays as a slower
// safety net (covers a dropped socket / Realtime not configured).
const POLL_MS = 90_000;
const TOKEN_REFRESH_MS = 50 * 60_000; // re-auth the socket before the 1h JWT expires

/**
 * Notification bell (Phase 8, slice 1).
 *
 * Shows an unread badge and a dropdown inbox. Data comes from `/api/notifications`
 * via lightweight polling (60s, only while the tab is visible + signed in). The
 * polling transport is interim — slice 3 replaces it with a Supabase Realtime
 * subscription without changing this component's shape.
 */
export default function HeaderNotificationBell() {
  const { t } = useTranslation();
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const [items, setItems] = useState<InboxItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => setMounted(true), []);

  const load = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await fetch("/api/notifications?limit=20", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      if (json?.success) {
        setItems(json.data.items);
        setUnread(json.data.unreadCount);
      }
    } catch {
      // network hiccup — keep last known state, next poll retries
    }
  }, [isAuthenticated]);

  // Poll while signed in and the tab is visible (safety net behind Realtime).
  useEffect(() => {
    if (!isAuthenticated) return;
    load();
    const tick = () => {
      if (document.visibilityState === "visible") load();
    };
    const interval = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [isAuthenticated, load]);

  // Supabase Realtime: authenticate the socket with a per-user JWT, then refresh
  // the inbox whenever a notification / receipt row changes. RLS restricts the
  // stream to the user's own rows + ALL broadcasts, so no client-side filter is
  // needed. Degrades silently to polling if Realtime isn't configured.
  useEffect(() => {
    if (!isAuthenticated) return;
    const supabase = getSupabaseBrowser();
    if (!supabase) return;

    let cancelled = false;
    let refreshTimer: ReturnType<typeof setInterval> | undefined;

    const authenticate = async () => {
      try {
        const res = await fetch("/api/notifications/realtime-token", { cache: "no-store" });
        if (!res.ok) return false;
        const json = await res.json();
        if (!json?.success) return false;
        await supabase.realtime.setAuth(json.data.token);
        return true;
      } catch {
        return false;
      }
    };

    const channel = supabase.channel("notifications-inbox");
    (async () => {
      const ok = await authenticate();
      if (!ok || cancelled) return;
      channel
        .on("postgres_changes", { event: "*", schema: "littlehouse", table: "notifications" }, () =>
          load(),
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "littlehouse", table: "notification_receipts" },
          () => load(),
        )
        .subscribe();
      refreshTimer = setInterval(authenticate, TOKEN_REFRESH_MS);
    })();

    return () => {
      cancelled = true;
      if (refreshTimer) clearInterval(refreshTimer);
      supabase.removeChannel(channel);
    };
  }, [isAuthenticated, load]);

  const open = async (e: React.MouseEvent<HTMLElement>) => {
    setAnchor(e.currentTarget);
    setLoading(true);
    await load();
    setLoading(false);
  };
  const close = () => setAnchor(null);

  const openItem = async (item: InboxItem) => {
    close();
    if (!item.read) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
      setUnread((u) => Math.max(0, u - 1));
      fetch(`/api/notifications/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "read" }),
      }).catch(() => {});
    }
    if (item.ctaUrl) router.push(item.ctaUrl);
  };

  const markAllRead = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnread(0);
    await fetch("/api/notifications/read-all", { method: "POST" }).catch(() => {});
  };

  // Hydration guard + only for signed-in users.
  if (!mounted || isLoading || !isAuthenticated) return null;

  return (
    <>
      <Tooltip title={t("notifications.title")}>
        <IconButton
          onClick={open}
          size="small"
          sx={{
            width: 36,
            height: 36,
            borderRadius: "10px",
            color: "text.secondary",
            border: "1px solid",
            borderColor: "divider",
            transition: "all 0.2s ease",
            "&:hover": { color: "primary.main", borderColor: "primary.main" },
          }}
        >
          <Badge
            badgeContent={unread}
            color="error"
            max={99}
            overlap="circular"
            sx={{ "& .MuiBadge-badge": { fontSize: 10, height: 16, minWidth: 16 } }}
          >
            {unread > 0 ? (
              <NotificationsOutlined sx={{ fontSize: 18 }} />
            ) : (
              <NotificationsNoneOutlined sx={{ fontSize: 18 }} />
            )}
          </Badge>
        </IconButton>
      </Tooltip>

      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={close}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { width: 360, maxWidth: "90vw", borderRadius: 2 } } }}
      >
        <Box
          sx={{
            px: 2,
            py: 1.25,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Typography sx={{ fontWeight: 600 }}>{t("notifications.title")}</Typography>
          {unread > 0 ? (
            <Button
              size="small"
              startIcon={<DoneAll sx={{ fontSize: 16 }} />}
              onClick={markAllRead}
              sx={{ textTransform: "none" }}
            >
              {t("notifications.markAllRead")}
            </Button>
          ) : null}
        </Box>
        <Divider />

        {loading && items.length === 0 ? (
          <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
            <CircularProgress size={22} />
          </Box>
        ) : items.length === 0 ? (
          <Box sx={{ px: 2, py: 4, textAlign: "center" }}>
            <Typography variant="body2" color="text.secondary">
              {t("notifications.empty")}
            </Typography>
          </Box>
        ) : (
          <Box sx={{ maxHeight: 420, overflowY: "auto" }}>
            {items.map((item) => (
              <ListItemButton
                key={item.id}
                onClick={() => openItem(item)}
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
                <Box sx={{ minWidth: 0 }}>
                  <Typography
                    variant="body2"
                    sx={{ fontWeight: item.read ? 400 : 600, lineHeight: 1.35 }}
                  >
                    {item.title}
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {item.body}
                  </Typography>
                  <Typography variant="caption" color="text.disabled">
                    {formatDistanceToNow(new Date(item.publishAt), { addSuffix: true })}
                  </Typography>
                </Box>
              </ListItemButton>
            ))}
          </Box>
        )}
      </Menu>
    </>
  );
}
