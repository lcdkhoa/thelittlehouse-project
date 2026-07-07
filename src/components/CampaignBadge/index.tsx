"use client";

/**
 * CampaignBadge (D-160) — the buyer-facing marker for an auto-applied AUTO
 * discount campaign. Shows the campaign name, the discount label (`−20%` /
 * `−49.000đ`), and — when the campaign has an `endsAt` — a live urgency
 * countdown ("Kết thúc sau 2 ngày 04:11:07"). Reused on `/pricing` and
 * `/upgrade`. Hydration-safe: the countdown line renders only after mount.
 */

import { useEffect, useState } from "react";
import type { SxProps, Theme } from "@mui/material";
import { Box, Chip, Stack, Typography } from "@mui/material";
import LocalOfferOutlinedIcon from "@mui/icons-material/LocalOfferOutlined";
import HourglassBottomOutlinedIcon from "@mui/icons-material/HourglassBottomOutlined";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";

export interface CampaignBadgeProps {
  /** Internal campaign name shown to the buyer (e.g. "Hè 2026"). */
  name: string;
  /** Pre-built discount label, e.g. "−20%" or "−49.000đ". */
  label: string;
  /** ISO end time; when set and in the future, a countdown is shown. */
  endsAt?: string | null;
  sx?: SxProps<Theme>;
}

const pad = (n: number) => String(n).padStart(2, "0");

export default function CampaignBadge({ name, label, endsAt, sx }: CampaignBadgeProps) {
  const { t } = useTranslation();
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (!endsAt) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [endsAt]);

  const remaining = endsAt && now != null ? new Date(endsAt).getTime() - now : null;
  let countdown: string | null = null;
  if (remaining != null && remaining > 0) {
    const totalSec = Math.floor(remaining / 1000);
    const days = Math.floor(totalSec / 86400);
    const clock = `${pad(Math.floor((totalSec % 86400) / 3600))}:${pad(
      Math.floor((totalSec % 3600) / 60),
    )}:${pad(totalSec % 60)}`;
    countdown = days > 0 ? t("promo.endsInDays", { days, clock }) : t("promo.endsIn", { clock });
  }

  return (
    <Box sx={{ display: "inline-flex", flexDirection: "column", gap: 0.5, ...sx }}>
      <Stack
        direction="row"
        spacing={0.75}
        sx={(theme) => ({
          alignItems: "center",
          alignSelf: "flex-start",
          px: 1,
          py: 0.5,
          borderRadius: `${tokens.radius.xs}px`,
          bgcolor: "primary.50",
          color: "primary.main",
          border: `1px solid ${theme.palette.primary.main}`,
        })}
      >
        <LocalOfferOutlinedIcon sx={{ fontSize: 16 }} />
        <Typography variant="caption" sx={{ fontWeight: 700 }}>
          {name}
        </Typography>
        <Chip size="small" color="primary" label={label} sx={{ height: 20, fontWeight: 700 }} />
      </Stack>
      {countdown && (
        <Stack
          direction="row"
          spacing={0.5}
          sx={{ alignItems: "center", color: "text.secondary" }}
        >
          <HourglassBottomOutlinedIcon sx={{ fontSize: 14 }} />
          <Typography variant="caption" sx={{ fontFamily: "var(--font-mono)" }}>
            {countdown}
          </Typography>
        </Stack>
      )}
    </Box>
  );
}
