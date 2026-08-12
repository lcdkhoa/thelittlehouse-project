"use client";

import { Avatar, Box, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { SproutIcon } from "@/components/icons";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";

export interface BehindRow {
  userId: string;
  name: string;
  image: string | null;
  completed: number;
  total: number;
  percent: number;
  /** Module em đó đang dừng lại; rỗng khi khóa chưa có module nào. */
  moduleTitle: string;
}

/**
 * "Em đang tụt lại" — xếp theo % hoàn thành THẤP NHẤT trong lớp.
 *
 * Cố ý KHÔNG phải "lâu không học": trong repo không có căn cứ nào để đặt ngưỡng
 * bao nhiêu ngày là bỏ học, nên một con số như thế sẽ là bịa.
 */
export default function FallingBehindPanel({
  courseId,
  rows,
}: {
  courseId: string;
  rows: BehindRow[];
}) {
  const { t } = useTranslation();

  return (
    <ModernPanel
      title={t("teach.hub.overview.fallingBehind")}
      count={rows.length || undefined}
      bodyPadding={rows.length === 0}
    >
      {rows.length === 0 ? (
        <ModernEmptyState
          icon={<SproutIcon size={32} />}
          description={t("teach.hub.overview.behindEmpty")}
        />
      ) : (
        rows.map((r) => (
          <Box
            key={r.userId}
            component={Link}
            href={`/teach/classroom/${courseId}/students/${r.userId}`}
            sx={{
              display: "grid",
              gridTemplateColumns: "28px 1fr auto",
              alignItems: "center",
              gap: 1.25,
              px: { xs: 2, sm: 2.5 },
              py: 1.25,
              borderBottom: "1px solid",
              borderColor: "divider",
              "&:last-of-type": { borderBottom: 0 },
              textDecoration: "none",
              color: "inherit",
              "&:hover": { backgroundColor: "action.hover" },
              "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" },
            }}
          >
            <Avatar src={r.image ?? undefined} sx={{ width: 28, height: 28, fontSize: 12 }}>
              {r.name[0]?.toUpperCase()}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                {r.name}
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block" }}>
                {t("teach.hub.overview.behindSub", {
                  completed: r.completed,
                  total: r.total,
                  module: r.moduleTitle,
                })}
              </Typography>
            </Box>
            <Stack sx={{ flexShrink: 0 }}>
              <ModernChip size="small" tone="warning" label={`${r.percent}%`} />
            </Stack>
          </Box>
        ))
      )}
    </ModernPanel>
  );
}
