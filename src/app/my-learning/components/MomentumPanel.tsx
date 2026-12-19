"use client";

import { Box, Card, CardContent, Stack, Tooltip, Typography } from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import {
  BookOpenIcon,
  CheckCircleIcon,
  FlameIcon,
  GraduationCapIcon,
  LockIcon,
  MedalIcon,
  SparkleIcon,
  StackIcon,
} from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import {
  badgeEarned,
  BADGE_KEYS,
  computeStreak,
  computeXp,
  type BadgeKey,
  type MomentumInput,
  type StreakResult,
} from "../utils/momentum";

/** Per-badge glyph (earned chips) — locked chips show a padlock instead. */
const BADGE_ICON: Record<BadgeKey, typeof FlameIcon> = {
  firstLesson: CheckCircleIcon,
  streak5: FlameIcon,
  lessons50: BookOpenIcon,
  firstCourse: GraduationCapIcon,
  courses3: StackIcon,
  firstCertificate: MedalIcon,
};

/** Earned chips cycle through a few warm tones for a lively-but-restrained row. */
const EARNED_TONES = ["warning", "success", "info"] as const;

/**
 * Momentum — the S4 "playful" panel on the In-Progress dashboard (D-172).
 * SHELLS ONLY: streak / XP-level / badges are derived read-time from existing
 * data (no persistence, no writes). The streak uses the viewer's LOCAL calendar
 * days, so it is computed after mount (guarded like other browser-state reads)
 * to keep the number 0 during SSR + the first client render (no hydration
 * mismatch), then filled in.
 */
export default function MomentumPanel({ input }: { input: MomentumInput }) {
  const { t } = useTranslation();
  const xp = useMemo(() => computeXp(input.completedCount), [input.completedCount]);

  const [streak, setStreak] = useState<StreakResult>({ current: 0, record: 0 });
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setStreak(computeStreak(input.completedAtISO, new Date()));
    setMounted(true);
  }, [input.completedAtISO]);

  // Pre-mount the streak reads 0/0 so SSR + hydration agree; streak-based badges
  // stay locked until then.
  const streakForBadges = mounted ? streak : { current: 0, record: 0 };
  const badges = BADGE_KEYS.map((key) => ({
    key,
    earned: badgeEarned(key, input, streakForBadges),
  }));
  const earnedCount = badges.filter((b) => b.earned).length;
  const lockedCount = badges.length - earnedCount;

  const xpPercent = Math.min(100, Math.round((xp.xpIntoLevel / xp.xpForLevel) * 100));

  return (
    <Card
      data-testid="momentum-panel"
      elevation={1}
      sx={{
        mb: 4,
        borderRadius: "var(--lh-radius-md)",
        border: "1px solid",
        borderColor: "divider",
        overflow: "hidden",
      }}
    >
      <CardContent sx={{ p: 3 }}>
        <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", mb: 0.25 }}>
          <FlameIcon size={14} sx={{ color: "primary.main" }} />
          <Typography
            variant="caption"
            sx={{
              color: "primary.main",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              fontSize: "0.625rem",
            }}
          >
            {t("myLearning.momentum.eyebrow")}
          </Typography>
        </Stack>
        <Typography variant="h6" sx={{ fontFamily: "var(--font-display)", fontWeight: 700, mb: 2 }}>
          {t("myLearning.momentum.title")}
        </Typography>

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "repeat(3, 1fr)" },
            gap: 1.75,
          }}
        >
          {/* Streak */}
          <StatTile tone="warning" icon={<FlameIcon size={23} />}>
            <StatNumber value={streak.current} unit={t("myLearning.momentum.streakUnit")} />
            <StatLabel>{t("myLearning.momentum.streak")}</StatLabel>
            <StatMeta>{t("myLearning.momentum.streakRecord", { count: streak.record })}</StatMeta>
          </StatTile>

          {/* XP / level */}
          <StatTile tone="primary" icon={<SparkleIcon size={23} />}>
            <StatNumber value={t("myLearning.momentum.level", { level: xp.level })} />
            <StatLabel>
              {t("myLearning.momentum.xp", { current: xp.xpIntoLevel, total: xp.xpForLevel })}
            </StatLabel>
            <Box
              sx={{
                mt: 1,
                height: 7,
                borderRadius: 99,
                bgcolor: "neutral.200",
                overflow: "hidden",
              }}
            >
              <Box
                sx={{
                  height: "100%",
                  width: `${xpPercent}%`,
                  borderRadius: 99,
                  background: (theme) =>
                    `linear-gradient(90deg, ${theme.palette.primary.main}, ${theme.palette.primary.light})`,
                }}
              />
            </Box>
          </StatTile>

          {/* Badges count */}
          <StatTile tone="secondary" icon={<MedalIcon size={23} />}>
            <StatNumber value={earnedCount} unit={`/ ${badges.length}`} />
            <StatLabel>{t("myLearning.momentum.badges")}</StatLabel>
            {lockedCount > 0 ? (
              <StatMeta>{t("myLearning.momentum.badgesLocked", { count: lockedCount })}</StatMeta>
            ) : null}
          </StatTile>
        </Box>

        {/* Badge row */}
        <Stack
          direction="row"
          spacing={1.25}
          sx={{ alignItems: "center", mt: 2, flexWrap: "wrap", rowGap: 1.25 }}
        >
          <Typography
            variant="caption"
            sx={{
              color: "text.secondary",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              mr: 0.25,
            }}
          >
            {t("myLearning.momentum.badges")}
          </Typography>
          {badges.map((b, i) => (
            <BadgeChip
              key={b.key}
              earned={b.earned}
              tone={EARNED_TONES[i % EARNED_TONES.length]}
              icon={BADGE_ICON[b.key]}
              label={t(`myLearning.momentum.badgeNames.${b.key}`)}
            />
          ))}
        </Stack>
      </CardContent>
    </Card>
  );
}

type Tone = "warning" | "primary" | "secondary" | "success" | "info";

/** A stat cell: a tinted icon tile + a text column. */
function StatTile({
  tone,
  icon,
  children,
}: {
  tone: Tone;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Stack
      direction="row"
      spacing={1.5}
      sx={{
        alignItems: "flex-start",
        p: 1.75,
        border: "1px solid",
        borderColor: "divider",
        borderRadius: "var(--lh-radius-md)",
        bgcolor: "background.default",
      }}
    >
      <Box
        sx={{
          width: 46,
          height: 46,
          flexShrink: 0,
          borderRadius: "var(--lh-radius-sm)",
          display: "grid",
          placeItems: "center",
          bgcolor: `${tone}.50`,
          color: tone === "warning" ? "warning.dark" : `${tone}.main`,
        }}
      >
        {icon}
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>{children}</Box>
    </Stack>
  );
}

function StatNumber({ value, unit }: { value: React.ReactNode; unit?: string }) {
  return (
    <Typography
      component="div"
      sx={{
        fontFamily: "var(--font-display)",
        fontWeight: 700,
        fontSize: "1.6rem",
        lineHeight: 1,
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {value}
      {unit ? (
        <Box component="span" sx={{ fontSize: "0.9rem", color: "text.secondary", ml: 0.5 }}>
          {unit}
        </Box>
      ) : null}
    </Typography>
  );
}

function StatLabel({ children }: { children: React.ReactNode }) {
  return (
    <Typography variant="body2" sx={{ fontWeight: 600, mt: 0.5 }}>
      {children}
    </Typography>
  );
}

function StatMeta({ children }: { children: React.ReactNode }) {
  return (
    <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 0.25 }}>
      {children}
    </Typography>
  );
}

/** A circular badge chip — toned + bordered when earned, dashed padlock when not. */
function BadgeChip({
  earned,
  tone,
  icon: Icon,
  label,
}: {
  earned: boolean;
  tone: (typeof EARNED_TONES)[number];
  icon: typeof FlameIcon;
  label: string;
}) {
  return (
    <Tooltip title={label}>
      <Box
        aria-label={label}
        sx={{
          width: 40,
          height: 40,
          borderRadius: "50%",
          display: "grid",
          placeItems: "center",
          ...(earned
            ? {
                bgcolor: `${tone}.50`,
                color: tone === "warning" ? "warning.dark" : `${tone}.main`,
                border: "1.5px solid",
                borderColor: `${tone}.main`,
              }
            : {
                bgcolor: "neutral.100",
                color: "neutral.400",
                border: "1.5px dashed",
                borderColor: "neutral.300",
              }),
        }}
      >
        {earned ? <Icon size={19} /> : <LockIcon size={18} />}
      </Box>
    </Tooltip>
  );
}
