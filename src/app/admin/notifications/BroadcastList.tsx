"use client";

import { Box, Stack, Typography } from "@mui/material";
import ModernChip from "@/components/ModernChip";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import TimeMargin, { timeMarginCellSx } from "../components/TimeMargin";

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
                display: "grid",
                gridTemplateColumns: "120px minmax(0, 1fr) auto",
                alignItems: "center",
                gap: 2,
                p: 1.5,
                borderRadius: "var(--lh-radius-sm)",
                border: "1px solid",
                borderColor: "divider",
              }}
            >
              <Box sx={timeMarginCellSx}>
                <TimeMargin at={n.publishAt} />
              </Box>
              <Typography
                variant="body2"
                sx={{
                  fontWeight: 700,
                  minWidth: 0,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {n.title}
              </Typography>
              <ModernChip
                tone={n.type === "MARKETING" ? "son" : "neutral"}
                label={t(
                  n.type === "MARKETING"
                    ? "admin.notifications.typeMarketing"
                    : "admin.notifications.typeSystem",
                )}
              />
            </Box>
          ))}
        </Stack>
      )}
    </ModernPanel>
  );
}
