"use client";

import { LinearProgress, Stack, Typography } from "@mui/material";
import ModernHelpTooltip from "@/components/ModernHelpTooltip";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import type { UsageSummary } from "@/lib/usage-metering";
import { formatDate } from "@/utils/format";

/** Bar colour by pressure. Amber warns before red blocks — no silent surprises. */
function toneFor(pct: number): "success" | "warning" | "error" {
  if (pct >= 100) return "error";
  if (pct >= 80) return "warning";
  return "success";
}

function UsageRow({
  label,
  used,
  limit,
  unit,
  hint,
  info,
}: {
  label: string;
  used: number;
  limit: number;
  unit: string;
  hint?: string;
  /** Longer explainer next to the label (ModernHelpTooltip), not a footer. */
  info?: string;
}) {
  const { locale } = useTranslation();
  const bcp47 = locale === "en" ? "en-US" : "vi-VN";
  const pct = limit > 0 ? Math.min(100, Math.floor((used / limit) * 100)) : used > 0 ? 100 : 0;

  return (
    <Stack spacing={0.75}>
      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {label}
          </Typography>
          {info ? (
            <ModernHelpTooltip title={info} variant="info" bare ariaLabel={label} />
          ) : null}
        </Stack>
        <Typography variant="body2" sx={{ color: "text.secondary", fontVariantNumeric: "tabular" }}>
          {used.toLocaleString(bcp47)} / {limit.toLocaleString(bcp47)} {unit}
        </Typography>
      </Stack>
      <LinearProgress
        variant="determinate"
        value={pct}
        color={toneFor(pct)}
        sx={{ height: 8, borderRadius: 4 }}
        aria-label={label}
      />
      {hint ? (
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {hint}
        </Typography>
      ) : null}
    </Stack>
  );
}

function StaticRow({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Stack spacing={0.5}>
      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {label}
        </Typography>
        <Typography variant="body2" sx={{ color: "text.secondary", fontVariantNumeric: "tabular" }}>
          {value}
        </Typography>
      </Stack>
      {hint ? (
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {hint}
        </Typography>
      ) : null}
    </Stack>
  );
}

/**
 * Teacher usage meter. Seats = learners in MANAGED ACTIVE classes (not a 30-day
 * activity window). periodLearners is display-only (Đ5) — never a gate.
 */
export default function UsagePanel({ initial }: { initial: UsageSummary }) {
  const { t, locale } = useTranslation();
  const bcp47 = locale === "en" ? "en-US" : "vi-VN";

  const bonusExp =
    initial.bonusExpiresAt != null ? new Date(initial.bonusExpiresAt as Date | string) : null;
  const bonusAlive = initial.bonusSeats > 0 && bonusExp != null && bonusExp.getTime() > Date.now();

  const seatsHint = bonusAlive
    ? t("teach.usage.bonusSeats", {
        count: initial.bonusSeats,
        date: formatDate(bonusExp!, locale),
      })
    : t("teach.usage.seatsHint");

  const bandwidthLabel = t("features.names.bandwidth_gb_per_month");

  return (
    <PageContainer tier="wide">
      <PageHeader
        eyebrow={t("teach.usage.eyebrow")}
        title={t("teach.usage.title")}
        subtitle={t("teach.usage.subtitle", { period: initial.period })}
      />
      <ModernPanel title={t("teach.usage.panelTitle")}>
        <Stack spacing={3}>
          <UsageRow
            label={t("teach.usage.seatsLabel")}
            used={initial.seats.used}
            limit={initial.seats.limit}
            unit={t("features.units.student")}
            hint={seatsHint}
          />
          <StaticRow
            label={t("teach.usage.perClassLabel")}
            value={`${initial.perClassLimit.toLocaleString(bcp47)} ${t("features.units.student")}`}
            hint={t("teach.usage.perClassHint")}
          />
          <StaticRow
            label={t("teach.usage.periodLearnersLabel")}
            value={initial.periodLearners.toLocaleString(bcp47)}
            hint={t("teach.usage.periodHelp")}
          />
          <UsageRow
            label={bandwidthLabel}
            used={initial.bandwidthGb.used}
            limit={initial.bandwidthGb.limit}
            unit={t("features.units.GB")}
            hint={t("teach.usage.bandwidthHint")}
            info={t("teach.usage.estimateNote")}
          />
          <UsageRow
            label={t("features.names.storage_max_mb")}
            used={initial.storageMb.used}
            limit={initial.storageMb.limit}
            unit={t("features.units.MB")}
            hint={t("teach.usage.storageHint")}
          />
        </Stack>
      </ModernPanel>
    </PageContainer>
  );
}
