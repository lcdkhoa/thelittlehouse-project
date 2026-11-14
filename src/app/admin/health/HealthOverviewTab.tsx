"use client";

import {
  Box,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import AdminEmptyState from "@/app/admin/components/AdminEmptyState";
import TimeMargin, { timeMarginCellSx } from "@/app/admin/components/TimeMargin";
import { adminTableSx } from "@/app/admin/components/table-sx";
import ModernChip from "@/components/ModernChip";
import { useTranslation } from "@/contexts/LocaleContext";
import { CRON_JOBS } from "@/lib/cron/registry";
import type { CronState } from "@/lib/cron/evaluate";
import { formatLastActive } from "@/lib/device-display";
import { formatIncidentKey } from "@/lib/health/incidents";
import type { HealthSummary } from "@/lib/health/run-health-check";
import {
  formatBytes,
  formatCronSchedule,
  formatDuration,
  formatNextRun,
  formatUptime,
} from "./health-helpers";

interface HealthOverviewTabProps {
  summary: HealthSummary | null;
  version: string;
  uptimeSec: number;
  emptyReason?: "never" | "failing";
  lastFailedAt?: string;
}

const ringShadow = (color: string) => `0 0 0 4px ${color}`;

export default function HealthOverviewTab({
  summary,
  version,
  uptimeSec,
  emptyReason = "never",
  lastFailedAt,
}: HealthOverviewTabProps) {
  const { t, locale } = useTranslation();

  if (!summary) {
    if (emptyReason === "failing" && lastFailedAt) {
      const formattedTime = formatLastActive(
        new Date(lastFailedAt),
        new Date(),
        locale === "vi" ? "vi" : "en",
        "Asia/Ho_Chi_Minh",
      );
      return (
        <AdminEmptyState message={t("admin.health.emptySummaryFailing", { time: formattedTime })} />
      );
    }
    return <AdminEmptyState message={t("admin.health.emptySummary")} />;
  }

  const hasIncidents = summary.openIncidents && summary.openIncidents.length > 0;

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      {/* Status Band */}
      <Box
        sx={(theme) => {
          const p = (theme.vars || theme).palette;
          const tone = hasIncidents ? p.error : p.success;
          return {
            display: "flex",
            gap: 1.5,
            alignItems: "center",
            p: 2,
            borderRadius: "var(--lh-radius-md)",
            bgcolor: `rgba(${tone.mainChannel} / 0.12)`,
            border: "1px solid",
            borderColor: `rgba(${tone.mainChannel} / 0.25)`,
          };
        }}
      >
        <Box
          sx={(theme) => {
            const p = (theme.vars || theme).palette;
            const tone = hasIncidents ? p.error : p.success;
            return {
              width: 12,
              height: 12,
              borderRadius: "var(--lh-radius-pill)",
              bgcolor: `${hasIncidents ? "error" : "success"}.main`,
              boxShadow: ringShadow(`rgba(${tone.mainChannel} / 0.2)`),
              flexShrink: 0,
            };
          }}
        />
        <Box sx={{ minWidth: 0 }}>
          <Typography
            sx={{
              fontWeight: 700,
              fontSize: "var(--lh-text-base)",
              color: "text.primary",
            }}
          >
            {hasIncidents
              ? t("admin.health.statusIncident", { count: summary.openIncidents.length })
              : t("admin.health.statusOk")}
          </Typography>
          <Typography
            sx={{
              color: "text.secondary",
              fontSize: "var(--lh-text-xs)",
              mt: 0.25,
            }}
          >
            {hasIncidents
              ? summary.openIncidents.map((k) => formatIncidentKey(k, t)).join(" · ")
              : t("admin.health.noRecentIncident")}
          </Typography>
        </Box>
      </Box>

      {/* 4 Metric Cards */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2, 1fr)",
            md: "repeat(4, 1fr)",
          },
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: "var(--lh-radius-md)",
          overflow: "hidden",
        }}
      >
        {/* Application */}
        <Box
          sx={{
            p: 2,
            borderRight: { md: "1px solid" },
            borderBottom: { xs: "1px solid", md: "none" },
            borderColor: "divider",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Box
              sx={{
                width: 8,
                height: 8,
                borderRadius: "var(--lh-radius-pill)",
                bgcolor: "success.main",
              }}
            />
            <Typography sx={{ fontSize: "var(--lh-text-xs)", color: "text.secondary" }}>
              {t("admin.health.app")}
            </Typography>
          </Box>
          <Typography
            sx={{
              fontFamily: "var(--font-mono)",
              fontWeight: 700,
              fontSize: "var(--lh-text-base)",
              mt: 0.5,
              wordBreak: "break-all",
            }}
          >
            {version}
          </Typography>
          <Typography sx={{ fontSize: "var(--lh-text-2xs)", color: "text.secondary", mt: 0.25 }}>
            {formatUptime(uptimeSec, t)}
          </Typography>
        </Box>

        {/* Database */}
        <Box
          sx={{
            p: 2,
            borderRight: { md: "1px solid" },
            borderBottom: { xs: "1px solid", md: "none" },
            borderColor: "divider",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Box
              sx={{
                width: 8,
                height: 8,
                borderRadius: "var(--lh-radius-pill)",
                bgcolor: summary.db.ok ? "success.main" : "error.main",
              }}
            />
            <Typography sx={{ fontSize: "var(--lh-text-xs)", color: "text.secondary" }}>
              {t("admin.health.db")}
            </Typography>
          </Box>
          <Typography
            sx={{
              fontWeight: 700,
              fontSize: "var(--lh-text-base)",
              mt: 0.5,
              color: summary.db.ok ? "text.primary" : "error.main",
            }}
          >
            {summary.db.ms !== null ? `${summary.db.ms} ms` : "—"}
          </Typography>
          <Typography sx={{ fontSize: "var(--lh-text-2xs)", color: "text.secondary", mt: 0.25 }}>
            {t("admin.health.dbQuery")}
          </Typography>
        </Box>

        {/* Log Storage */}
        <Box
          sx={{
            p: 2,
            borderRight: { md: "1px solid" },
            borderBottom: { xs: "1px solid", sm: "none" },
            borderColor: "divider",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Box
              sx={{
                width: 8,
                height: 8,
                borderRadius: "var(--lh-radius-pill)",
                bgcolor: summary.logDir.ok ? "success.main" : "error.main",
              }}
            />
            <Typography sx={{ fontSize: "var(--lh-text-xs)", color: "text.secondary" }}>
              {t("admin.health.logDir")}
            </Typography>
          </Box>
          <Typography sx={{ fontWeight: 700, fontSize: "var(--lh-text-base)", mt: 0.5 }}>
            {formatBytes(summary.logDir.usedBytes)}
          </Typography>
          <Typography sx={{ fontSize: "var(--lh-text-2xs)", color: "text.secondary", mt: 0.25 }}>
            {summary.logDir.ok
              ? summary.logDir.freeBytes
                ? t("admin.health.logWritableFree", {
                    free: formatBytes(summary.logDir.freeBytes),
                  })
                : t("admin.health.logWritable")
              : t("admin.health.logNotWritable")}
          </Typography>
        </Box>

        {/* 24h Errors */}
        <Box sx={{ p: 2 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Box
              sx={{
                width: 8,
                height: 8,
                borderRadius: "var(--lh-radius-pill)",
                bgcolor: summary.errors24h.needsAttention > 0 ? "warning.main" : "success.main",
              }}
            />
            <Typography sx={{ fontSize: "var(--lh-text-xs)", color: "text.secondary" }}>
              {t("admin.health.errors24h")}
            </Typography>
          </Box>
          <Typography sx={{ fontWeight: 700, fontSize: "var(--lh-text-base)", mt: 0.5 }}>
            {t("admin.health.newErrorsCount", { count: summary.errors24h.needsAttention })}
          </Typography>
          <Typography sx={{ fontSize: "var(--lh-text-2xs)", color: "text.secondary", mt: 0.25 }}>
            {t("admin.health.occurrencesAndWarnings", {
              occurrences: summary.errors24h.occurrences,
              warnings: summary.errors24h.warnings,
            })}
          </Typography>
        </Box>
      </Box>

      {/* No Alert Emails configured reminder */}
      {!summary.alertEmailsConfigured && (
        <Box
          sx={{
            p: 1.5,
            px: 2,
            bgcolor: "action.hover",
            border: "1px solid",
            borderColor: "divider",
            borderRadius: "var(--lh-radius-sm)",
          }}
        >
          <Typography sx={{ fontSize: "var(--lh-text-xs)", color: "warning.dark" }}>
            {t("admin.health.noAlertEmails")}
          </Typography>
        </Box>
      )}

      {/* Cron Section */}
      <Box sx={{ mt: 1 }}>
        <Typography sx={{ fontWeight: 700, fontSize: "var(--lh-text-base)", mb: 0.5 }}>
          {t("admin.health.cronTitle")}
        </Typography>
        <Typography sx={{ fontSize: "var(--lh-text-xs)", color: "text.secondary", mb: 1.5 }}>
          {t("admin.health.cronHint")}
        </Typography>

        <TableContainer
          sx={{
            bgcolor: "background.paper",
            border: "1px solid",
            borderColor: "divider",
            borderRadius: "var(--lh-radius-md)",
            overflowX: "auto",
          }}
        >
          <Table
            size="small"
            sx={{
              ...adminTableSx,
              minWidth: 640,
              "& .MuiTableCell-root": { py: 1.25, px: { xs: 1, sm: 2 } },
            }}
          >
            <TableHead>
              <TableRow sx={{ bgcolor: "action.hover" }}>
                <TableCell
                  sx={{
                    ...timeMarginCellSx,
                    fontWeight: 700,
                    fontSize: "var(--lh-text-2xs)",
                    color: "text.secondary",
                    bgcolor: "action.hover",
                    py: 1.25,
                  }}
                >
                  {t("admin.health.cronColLastRun")}
                </TableCell>
                <TableCell
                  sx={{
                    fontWeight: 700,
                    fontSize: "var(--lh-text-2xs)",
                    color: "text.secondary",
                    bgcolor: "action.hover",
                    py: 1.25,
                  }}
                >
                  {t("admin.health.cronColName")}
                </TableCell>
                <TableCell
                  sx={{
                    fontWeight: 700,
                    fontSize: "var(--lh-text-2xs)",
                    color: "text.secondary",
                    bgcolor: "action.hover",
                    py: 1.25,
                  }}
                >
                  {t("admin.health.cronColSchedule")}
                </TableCell>
                <TableCell
                  sx={{
                    fontWeight: 700,
                    fontSize: "var(--lh-text-2xs)",
                    color: "text.secondary",
                    bgcolor: "action.hover",
                    py: 1.25,
                  }}
                >
                  {t("admin.health.cronColResult")}
                </TableCell>
                <TableCell
                  sx={{
                    fontWeight: 700,
                    fontSize: "var(--lh-text-2xs)",
                    color: "text.secondary",
                    bgcolor: "action.hover",
                    py: 1.25,
                  }}
                >
                  {t("admin.health.cronColDuration")}
                </TableCell>
                <TableCell
                  sx={{
                    fontWeight: 700,
                    fontSize: "var(--lh-text-2xs)",
                    color: "text.secondary",
                    bgcolor: "action.hover",
                    py: 1.25,
                  }}
                >
                  {t("admin.health.cronColNextRun")}
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {CRON_JOBS.map((job) => {
                const cronStatus = summary?.crons?.find((c) => c.name === job.name);
                const state = cronStatus?.state ?? "never";

                const cronStateToneMap: Record<
                  CronState,
                  { tone: "success" | "error" | "warning" | "neutral"; labelKey: string }
                > = {
                  ok: { tone: "success", labelKey: "admin.health.cronState.ok" },
                  failed: { tone: "error", labelKey: "admin.health.cronState.failed" },
                  hung: { tone: "error", labelKey: "admin.health.cronState.hung" },
                  overdue: { tone: "warning", labelKey: "admin.health.cronState.overdue" },
                  never: { tone: "neutral", labelKey: "admin.health.cronState.never" },
                };

                const failedCount = typeof cronStatus?.failed === "number" ? cronStatus.failed : 0;
                const hasFailures = state === "ok" && failedCount > 0;
                const tone = hasFailures ? "warning" : (cronStateToneMap[state]?.tone ?? "neutral");
                const label = hasFailures
                  ? t("admin.health.cronState.okWithFailures", { count: failedCount })
                  : t(cronStateToneMap[state]?.labelKey ?? "admin.health.cronState.never");

                return (
                  <TableRow key={job.name} hover>
                    <TableCell sx={timeMarginCellSx}>
                      <TimeMargin at={cronStatus?.lastStartedAt ?? null} />
                    </TableCell>
                    <TableCell>
                      <Typography
                        component="span"
                        sx={{
                          fontFamily: "var(--font-mono)",
                          fontWeight: 700,
                          fontSize: "var(--lh-text-xs)",
                        }}
                      >
                        {job.name}
                      </Typography>
                      <Typography
                        component="div"
                        sx={{
                          fontSize: "var(--lh-text-2xs)",
                          color: "text.secondary",
                          mt: 0.25,
                        }}
                      >
                        {t(job.labelKey)}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ fontSize: "var(--lh-text-xs)", whiteSpace: "nowrap" }}>
                      {formatCronSchedule(job.schedule, t)}
                    </TableCell>
                    <TableCell>
                      <ModernChip
                        tone={tone}
                        label={label}
                        sx={{
                          fontWeight: 700,
                          fontSize: "var(--lh-text-2xs)",
                          borderRadius: "var(--lh-radius-pill)",
                        }}
                      />
                    </TableCell>
                    <TableCell
                      sx={{
                        fontSize: "var(--lh-text-xs)",
                        color: cronStatus?.durationMs != null ? "text.primary" : "text.secondary",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {formatDuration(cronStatus?.durationMs, locale === "vi" ? "vi" : "en")}
                    </TableCell>
                    <TableCell sx={{ fontSize: "var(--lh-text-xs)", whiteSpace: "nowrap" }}>
                      {cronStatus?.nextRunAt ? formatNextRun(cronStatus.nextRunAt, t) : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </Box>
    </Box>
  );
}
