"use client";

import { Box, Stack, Typography } from "@mui/material";
import ModernChip from "@/components/ModernChip";
import ModernPanel from "@/components/ModernPanel";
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

  return (
    <ModernPanel title={t("admin.notifications.recent")} count={items.length}>
      {items.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          {t("admin.notifications.none")}
        </Typography>
      ) : (
        <Stack spacing={1.5}>
          {items.map((n) => (
            <Box
              key={n.id}
              sx={{
                p: 2,
                borderRadius: "var(--lh-radius-sm)",
                border: "1px solid",
                borderColor: "divider",
                display: "flex",
                alignItems: "center",
                gap: 1.5,
              }}
            >
              <ModernChip tone={n.type === "MARKETING" ? "son" : "neutral"} label={n.type} />
              <Typography variant="body2" sx={{ flex: 1, fontWeight: 500 }}>
                {n.title}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {new Date(n.publishAt).toLocaleString()}
              </Typography>
            </Box>
          ))}
        </Stack>
      )}
    </ModernPanel>
  );
}
