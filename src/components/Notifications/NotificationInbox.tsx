"use client";

import { MarkAllReadIcon } from "@/components/icons";
import { Box, Button, CircularProgress, Divider, Paper, Stack, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { safeInternalPath } from "@/utils/safe-internal-path";
import NotificationListItem, { type NotificationItem } from "./NotificationListItem";

const PAGE_SIZE = 20;

/**
 * Full notification inbox for `/notification`. Reads the same
 * `/api/notifications` endpoint as the header bell, but paginates the full
 * history via the cursor ("load more") and supports per-item dismiss. The bell
 * stays the quick-glance surface; this is the durable list.
 */
export default function NotificationInbox() {
  const { t } = useTranslation();
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  const snackbar = useSnackbar();
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchPage = useCallback(async (cur: string | null) => {
    const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (cur) params.set("cursor", cur);
    const res = await fetch(`/api/notifications?${params.toString()}`, { cache: "no-store" });
    if (!res.ok) throw new Error("fetch failed");
    const json = await res.json();
    if (!json?.success) throw new Error("fetch failed");
    return json.data as {
      items: NotificationItem[];
      unreadCount: number;
      nextCursor: string | null;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchPage(null)
      .then((data) => {
        if (!active) return;
        setItems(data.items);
        setUnread(data.unreadCount);
        setCursor(data.nextCursor);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchPage]);

  const loadMore = async () => {
    /* v8 ignore next -- defensive guard: the "Load more" button only renders when
       cursor is set and is disabled while loadingMore, so neither branch is
       reachable through the rendered UI. */
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const data = await fetchPage(cursor);
      setItems((prev) => [...prev, ...data.items]);
      setCursor(data.nextCursor);
    } catch {
      // keep current list; the button stays available to retry
    } finally {
      setLoadingMore(false);
    }
  };

  const openItem = (item: NotificationItem) => {
    if (!item.read) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
      setUnread((u) => Math.max(0, u - 1));
      fetch(`/api/notifications/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "read" }),
      }).catch(() => {});
    }
    const to = safeInternalPath(item.ctaUrl);
    if (to) router.push(to);
  };

  const dismissItem = (item: NotificationItem) => {
    setItems((prev) => prev.filter((n) => n.id !== item.id));
    if (!item.read) setUnread((u) => Math.max(0, u - 1));
    fetch(`/api/notifications/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "dismiss" }),
    }).catch(() => {});
  };

  /**
   * Optimistic, and it has to be: the button is gated on `unread > 0`, so the
   * synchronous `setUnread(0)` unmounts it on click and there is nowhere left to
   * draw a spinner. But the write was `.catch(() => {})` — a failure left the
   * inbox claiming "all read" until the next reload (D-347/D7). Roll back and
   * say so, the same shape ModernFavoriteButton uses.
   */
  const markAllRead = async () => {
    const prevItems = items;
    const prevUnread = unread;
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnread(0);
    try {
      const res = await fetch("/api/notifications/read-all", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) throw new Error();
    } catch {
      setItems(prevItems);
      setUnread(prevUnread);
      snackbar.error(t("notifications.markAllReadFailed"));
    }
  };

  return (
    <Paper
      elevation={1}
      sx={{
        borderRadius: "var(--lh-radius-md)",
        border: "1px solid",
        borderColor: "divider",
        overflow: "hidden",
      }}
    >
      <Box
        sx={{
          px: 3,
          py: 2,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 2,
        }}
      >
        <Typography variant="h6">{t("notifications.title")}</Typography>
        {unread > 0 ? (
          <Button
            size="small"
            startIcon={<MarkAllReadIcon size={16} />}
            onClick={() => void markAllRead()}
            sx={{ textTransform: "none" }}
          >
            {t("notifications.markAllRead")}
          </Button>
        ) : null}
      </Box>
      <Divider />

      {loading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
          <CircularProgress size={24} />
        </Box>
      ) : items.length === 0 ? (
        <Box sx={{ px: 3, py: 6, textAlign: "center" }}>
          <Typography variant="body2" color="text.secondary">
            {t("notifications.empty")}
          </Typography>
        </Box>
      ) : (
        <>
          <Stack divider={<Divider />}>
            {items.map((item) => (
              <NotificationListItem
                key={item.id}
                item={item}
                clampBody={false}
                onClick={() => openItem(item)}
                onDismiss={() => dismissItem(item)}
              />
            ))}
          </Stack>
          {cursor ? (
            <>
              <Divider />
              <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
                <Button onClick={loadMore} disabled={loadingMore} sx={{ textTransform: "none" }}>
                  {loadingMore ? <CircularProgress size={18} /> : t("notifications.loadMore")}
                </Button>
              </Box>
            </>
          ) : null}
        </>
      )}
    </Paper>
  );
}
