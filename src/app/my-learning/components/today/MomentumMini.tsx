"use client";

import { Box, Card, CardContent, Dialog, DialogContent, Stack, Typography } from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import ModernButton from "@/components/ModernButton";
import { FlameIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import MomentumPanel from "../MomentumPanel";
import {
  computeStreak,
  computeXp,
  type MomentumInput,
  type StreakResult,
} from "../../utils/momentum";

export interface MomentumMiniProps {
  input: MomentumInput;
}

export default function MomentumMini({ input }: MomentumMiniProps) {
  const { t } = useTranslation();
  const xp = useMemo(() => computeXp(input.completedCount), [input.completedCount]);

  const [streak, setStreak] = useState<StreakResult>({ current: 0, record: 0 });
  const [mounted, setMounted] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    setStreak(computeStreak(input.completedAtISO, new Date()));
    setMounted(true);
  }, [input.completedAtISO]);

  const currentStreak = mounted ? streak.current : 0;

  return (
    <Card
      elevation={0}
      data-testid="momentum-mini"
      sx={{
        mb: 3,
        borderRadius: "var(--lh-radius-md)",
        border: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
      }}
    >
      <CardContent sx={{ p: 2.5, "&:last-child": { pb: 2.5 } }}>
        <Stack spacing={1}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Box
              sx={{
                width: 36,
                height: 36,
                borderRadius: "var(--lh-radius-sm)",
                bgcolor: "warning.light",
                color: "warning.main",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <FlameIcon size={20} />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body1" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
                {t("myLearning.today.streakDays", { count: currentStreak })}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t("myLearning.today.levelXp", { level: xp.level, xp: xp.xp })}
              </Typography>
            </Box>
          </Box>

          <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
            {t("myLearning.today.streakKeepGoing")}
          </Typography>

          <Box sx={{ pt: 0.5 }}>
            <ModernButton
              buttonVariant="secondary"
              size="small"
              onClick={() => setDialogOpen(true)}
              sx={{ width: "100%" }}
            >
              {t("myLearning.today.viewAchievements")}
            </ModernButton>
          </Box>
        </Stack>
      </CardContent>

      {/* ── Dialog xem thành tích đầy đủ (chứa MomentumPanel cũ với đầy đủ huy hiệu) ── */}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        maxWidth="md"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              borderRadius: "var(--lh-radius-lg)",
              p: { xs: 1, sm: 2 },
            },
          },
        }}
      >
        <DialogContent sx={{ p: { xs: 1, sm: 2 } }}>
          <MomentumPanel input={input} />
          <Box sx={{ textAlign: "right", mt: 2 }}>
            <ModernButton buttonVariant="secondary" onClick={() => setDialogOpen(false)}>
              {t("common.close")}
            </ModernButton>
          </Box>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
