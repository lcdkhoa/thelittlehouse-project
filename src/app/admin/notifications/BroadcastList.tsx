"use client";

import { Chip, Paper, Stack, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";

interface Item {
  id: string;
  type: string;
  title: string;
  publishAt: string;
  expiresAt: string | null;
}

/** Recent broadcasts (audience = ALL), newest first. */
export default function BroadcastList({ items }: { items: Item[] }) {
  const { t } = useTranslation();

  if (items.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary">
        {t("admin.notifications.none")}
      </Typography>
    );
  }

  return (
    <Stack spacing={1.5}>
      <Typography variant="h6">{t("admin.notifications.recent")}</Typography>
      {items.map((n) => (
        <Paper
          key={n.id}
          variant="outlined"
          sx={{ p: 2, borderRadius: "12px", display: "flex", alignItems: "center", gap: 1.5 }}
        >
          <Chip
            label={n.type}
            size="small"
            color={n.type === "MARKETING" ? "secondary" : "default"}
            variant="outlined"
          />
          <Typography variant="body2" sx={{ flex: 1, fontWeight: 500 }}>
            {n.title}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {new Date(n.publishAt).toLocaleString()}
          </Typography>
        </Paper>
      ))}
    </Stack>
  );
}
