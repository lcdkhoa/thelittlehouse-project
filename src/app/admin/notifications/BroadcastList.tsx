"use client";

import { Paper, Stack, Typography } from "@mui/material";
import ModernChip from "@/components/ModernChip";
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
          <ModernChip tone={n.type === "MARKETING" ? "son" : "neutral"} label={n.type} />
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
