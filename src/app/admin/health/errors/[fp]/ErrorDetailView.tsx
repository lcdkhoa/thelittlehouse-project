"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Box, Button, Chip, CircularProgress, Typography } from "@mui/material";
import AdminEmptyState from "@/app/admin/components/AdminEmptyState";
import AdminPageHeader from "@/app/admin/components/AdminPageHeader";
import { CheckIcon, XIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import type { DisplayStatus } from "@/lib/observability/issue-status";
import type { ErrorGroup } from "@/lib/observability/log-reader";
import { describeUserAgent } from "@/lib/user-agent";
import { formatDate } from "@/utils/format";
import { maskStackLines } from "../../health-helpers";

const NOOP_SNACKBAR = {
  show: () => {},
  success: () => {},
  error: () => {},
  info: () => {},
  warning: () => {},
};

function useSafeSnackbar() {
  try {
    return useSnackbar();
  } catch {
    return NOOP_SNACKBAR;
  }
}

export type ErrorDetailData = Omit<ErrorGroup, "status"> & {
  status: DisplayStatus;
  issue: {
    status: string;
    resolvedAt: string | null;
    resolvedVersion: string | null;
  } | null;
};

interface ErrorDetailViewProps {
  fp: string;
}

export default function ErrorDetailView({ fp }: ErrorDetailViewProps) {
  const { t, locale } = useTranslation();
  const snackbar = useSafeSnackbar();

  const [data, setData] = useState<ErrorDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [patchingAction, setPatchingAction] = useState<"RESOLVED" | "IGNORED" | null>(null);
  const [showLibraries, setShowLibraries] = useState(false);
  const [notFound, setNotFound] = useState(false);

  const fetchDetail = useCallback(async () => {
    setLoading(true);
    setNotFound(false);
    try {
      const res = await fetch(`/api/admin/health/errors/${fp}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        if (res.status === 404) {
          setNotFound(true);
          return;
        }
        throw new Error(json.error || "Failed to fetch error detail");
      }
      setData(json.data);
    } catch {
      snackbar.error(t("admin.health.updateFailed"));
    } finally {
      setLoading(false);
    }
  }, [fp, snackbar, t]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  const handlePatch = async (nextStatus: "RESOLVED" | "IGNORED") => {
    setPatchingAction(nextStatus);
    try {
      const res = await fetch(`/api/admin/health/errors/${fp}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to update status");
      }
      snackbar.success(t("admin.health.updateSuccess"));
      fetchDetail();
    } catch {
      snackbar.error(t("admin.health.updateFailed"));
    } finally {
      setPatchingAction(null);
    }
  };

  const renderStatusChip = (st: DisplayStatus) => {
    if (st === "new") {
      return (
        <Chip
          label={t("admin.health.statusNew")}
          size="small"
          sx={{
            bgcolor: "error.light",
            color: "error.dark",
            fontWeight: 700,
            fontSize: "var(--lh-text-2xs)",
          }}
        />
      );
    }
    if (st === "regressed") {
      return (
        <Chip
          label={t("admin.health.statusRegressed")}
          size="small"
          sx={{
            bgcolor: "warning.light",
            color: "warning.dark",
            fontWeight: 700,
            fontSize: "var(--lh-text-2xs)",
          }}
        />
      );
    }
    if (st === "resolved") {
      return (
        <Chip
          label={t("admin.health.filterResolved")}
          size="small"
          sx={{
            bgcolor: "success.light",
            color: "success.dark",
            fontWeight: 700,
            fontSize: "var(--lh-text-2xs)",
          }}
        />
      );
    }
    return (
      <Chip
        label={t("admin.health.filterIgnored")}
        size="small"
        sx={{
          bgcolor: "action.hover",
          color: "text.secondary",
          fontWeight: 700,
          fontSize: "var(--lh-text-2xs)",
        }}
      />
    );
  };

  if (loading) {
    return (
      <Box sx={{ p: 6, display: "flex", justifyContent: "center" }}>
        <CircularProgress size={32} aria-label={t("common.loading")} />
      </Box>
    );
  }

  if (notFound || !data) {
    return (
      <Box sx={{ p: { xs: 2, sm: 3 } }}>
        <AdminPageHeader
          title={t("admin.health.errorDetail")}
          breadcrumbs={[
            { label: t("admin.health.crumbSystem"), href: "/admin/audits" },
            { label: t("admin.health.title"), href: "/admin/health" },
            { label: t("admin.health.tabErrors"), href: "/admin/health?tab=errors" },
          ]}
        />
        <AdminEmptyState message={t("admin.health.errorNotFound")} />
        <Box sx={{ mt: 2, textAlign: "center" }}>
          <Button component={Link} href="/admin/health?tab=errors" variant="outlined" size="small">
            {t("admin.health.backToErrors")}
          </Button>
        </Box>
      </Box>
    );
  }

  const sourceLabel =
    data.source === "api" && data.latest?.status
      ? `API · ${data.latest.status}`
      : data.source === "api"
        ? "API · 500"
        : data.source.toUpperCase();

  const isRegressed = data.status === "regressed";
  const { displayedLines, hiddenCount } = maskStackLines(data.latest?.stack);

  const hourlyMax = Math.max(1, ...(data.hourly || []));

  const formatTimestamp = (iso: string) => {
    try {
      const d = new Date(iso);
      return new Intl.DateTimeFormat(locale === "vi" ? "vi" : "en", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
        timeZone: "Asia/Ho_Chi_Minh",
      }).format(d);
    } catch {
      return iso;
    }
  };

  return (
    <Box sx={{ p: { xs: 2, sm: 3 }, display: "flex", flexDirection: "column", gap: 2.5 }}>
      {/* Header & Breadcrumb */}
      <AdminPageHeader
        title={t("admin.health.errorDetail")}
        breadcrumbs={[
          { label: t("admin.health.crumbSystem"), href: "/admin/audits" },
          { label: t("admin.health.title"), href: "/admin/health" },
          { label: t("admin.health.tabErrors"), href: "/admin/health?tab=errors" },
        ]}
      />

      {/* ID Strip */}
      <Box
        sx={{
          p: 2,
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: "var(--lh-radius-md)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 2,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography
            sx={{
              fontWeight: 700,
              fontSize: "var(--lh-text-base)",
              lineHeight: 1.4,
            }}
          >
            {data.msg}
          </Typography>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              flexWrap: "wrap",
              mt: 0.75,
              fontSize: "var(--lh-text-xs)",
              color: "text.secondary",
            }}
          >
            {renderStatusChip(data.status)}
            <Chip
              label={sourceLabel}
              size="small"
              sx={{
                bgcolor: "action.hover",
                color: "text.secondary",
                fontSize: "var(--lh-text-2xs)",
                fontWeight: 700,
              }}
            />
            {data.route && (
              <Typography
                component="span"
                sx={{
                  fontFamily: "var(--font-mono)",
                  fontSize: "var(--lh-text-xs)",
                  color: "text.secondary",
                }}
              >
                {data.route}
              </Typography>
            )}
            <Typography component="span" sx={{ fontSize: "var(--lh-text-xs)" }}>
              {t("admin.health.countStats", {
                count: data.count,
                firstSeen: formatDate(data.firstSeen, locale),
                lastSeen: formatDate(data.lastSeen, locale),
              })}{" "}
              <Typography
                component="span"
                sx={{ fontFamily: "var(--font-mono)", fontSize: "inherit", fontWeight: 600 }}
              >
                {data.latest?.version}
              </Typography>
            </Typography>
          </Box>
        </Box>

        {/* Action Buttons */}
        <Box sx={{ display: "inline-flex", gap: 1, alignItems: "center" }}>
          <Button
            variant="outlined"
            size="small"
            onClick={() => handlePatch("RESOLVED")}
            disabled={data.status === "resolved" || patchingAction !== null}
            sx={{
              display: "inline-flex",
              gap: 0.75,
              alignItems: "center",
              fontSize: "var(--lh-text-xs)",
              fontWeight: 600,
            }}
          >
            {patchingAction === "RESOLVED" ? (
              <CircularProgress size={16} sx={{ mr: 0.5 }} />
            ) : (
              <CheckIcon size={16} />
            )}
            {t("admin.health.actionMarkResolved")}
          </Button>

          <Button
            variant="outlined"
            size="small"
            onClick={() => handlePatch("IGNORED")}
            disabled={data.status === "ignored" || patchingAction !== null}
            sx={{
              display: "inline-flex",
              gap: 0.75,
              alignItems: "center",
              fontSize: "var(--lh-text-xs)",
              fontWeight: 600,
            }}
          >
            {patchingAction === "IGNORED" ? (
              <CircularProgress size={16} sx={{ mr: 0.5 }} />
            ) : (
              <XIcon size={16} />
            )}
            {t("admin.health.actionMarkIgnored")}
          </Button>
        </Box>
      </Box>

      {/* Regressed Banner */}
      {isRegressed && (
        <Box
          sx={{
            p: 1.5,
            px: 2,
            bgcolor: "warning.light",
            border: "1px solid",
            borderColor: "warning.main",
            borderRadius: "var(--lh-radius-sm)",
          }}
        >
          <Typography
            sx={{
              fontSize: "var(--lh-text-xs)",
              fontWeight: 600,
              color: "warning.dark",
            }}
          >
            {t("admin.health.regressedBanner", {
              resolvedVersion: data.issue?.resolvedVersion ?? "—",
              currentVersion: data.latest?.version ?? "—",
            })}
          </Typography>
        </Box>
      )}

      {/* Two Column Layout */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
          gap: 2.5,
        }}
      >
        {/* Left Column: Latest Sample */}
        <Box>
          <Typography sx={{ fontWeight: 700, fontSize: "var(--lh-text-base)", mb: 1 }}>
            {t("admin.health.latestSample")}
          </Typography>
          <Box
            sx={{
              bgcolor: "background.paper",
              border: "1px solid",
              borderColor: "divider",
              borderRadius: "var(--lh-radius-md)",
              overflow: "hidden",
              display: "grid",
              gridTemplateColumns: "130px minmax(0, 1fr)",
              fontSize: "var(--lh-text-xs)",
            }}
          >
            {/* Row 1: Time */}
            <Box
              sx={{
                p: 1.25,
                px: 1.5,
                bgcolor: "action.hover",
                borderRight: "2px solid",
                borderColor: "error.light",
                textAlign: "right",
                color: "text.secondary",
                borderBottom: "1px solid",
                borderBottomColor: "divider",
              }}
            >
              {t("admin.health.time")}
            </Box>
            <Box
              sx={{
                p: 1.25,
                px: 1.5,
                borderBottom: "1px solid",
                borderBottomColor: "divider",
              }}
            >
              {data.latest?.ts ? formatTimestamp(data.latest.ts) : "—"}
            </Box>

            {/* Row 2: Request */}
            <Box
              sx={{
                p: 1.25,
                px: 1.5,
                bgcolor: "action.hover",
                borderRight: "2px solid",
                borderColor: "error.light",
                textAlign: "right",
                color: "text.secondary",
                borderBottom: "1px solid",
                borderBottomColor: "divider",
              }}
            >
              {t("admin.health.request")}
            </Box>
            <Box
              sx={{
                p: 1.25,
                px: 1.5,
                fontFamily: "var(--font-mono)",
                wordBreak: "break-all",
                borderBottom: "1px solid",
                borderBottomColor: "divider",
              }}
            >
              {data.latest?.url || data.latest?.route || "—"}
            </Box>

            {/* Row 3: Request id */}
            <Box
              sx={{
                p: 1.25,
                px: 1.5,
                bgcolor: "action.hover",
                borderRight: "2px solid",
                borderColor: "error.light",
                textAlign: "right",
                color: "text.secondary",
                borderBottom: "1px solid",
                borderBottomColor: "divider",
              }}
            >
              {t("admin.health.requestId")}
            </Box>
            <Box
              sx={{
                p: 1.25,
                px: 1.5,
                fontFamily: "var(--font-mono)",
                borderBottom: "1px solid",
                borderBottomColor: "divider",
              }}
            >
              {data.latest?.requestId || "—"}
            </Box>

            {/* Row 4: Browser */}
            <Box
              sx={{
                p: 1.25,
                px: 1.5,
                bgcolor: "action.hover",
                borderRight: "2px solid",
                borderColor: "error.light",
                textAlign: "right",
                color: "text.secondary",
                borderBottom: "1px solid",
                borderBottomColor: "divider",
              }}
            >
              {t("admin.health.browser")}
            </Box>
            <Box
              sx={{
                p: 1.25,
                px: 1.5,
                borderBottom: "1px solid",
                borderBottomColor: "divider",
              }}
            >
              {describeUserAgent(data.latest?.ua)}
            </Box>

            {/* Row 5: Version */}
            <Box
              sx={{
                p: 1.25,
                px: 1.5,
                bgcolor: "action.hover",
                borderRight: "2px solid",
                borderColor: "error.light",
                textAlign: "right",
                color: "text.secondary",
              }}
            >
              {t("admin.health.appVersion")}
            </Box>
            <Box
              sx={{
                p: 1.25,
                px: 1.5,
                fontFamily: "var(--font-mono)",
              }}
            >
              {data.latest?.version || "—"}
            </Box>
          </Box>
        </Box>

        {/* Right Column: 24h Bar Chart */}
        <Box>
          <Typography sx={{ fontWeight: 700, fontSize: "var(--lh-text-base)", mb: 1 }}>
            {t("admin.health.hourlyDistribution")}
          </Typography>
          <Box
            sx={{
              height: 178,
              bgcolor: "background.paper",
              border: "1px solid",
              borderColor: "divider",
              borderRadius: "var(--lh-radius-md)",
              p: 2,
              display: "flex",
              alignItems: "flex-end",
              gap: 0.5,
            }}
          >
            {(data.hourly || new Array(24).fill(0)).map((cnt, slot) => {
              const heightPct = Math.max(3, Math.round((cnt / hourlyMax) * 100));
              const isCurrentHour = slot === 23;

              let barBg = "action.hover";
              if (isCurrentHour) {
                barBg = "error.main";
              } else if (cnt > 0) {
                barBg = "action.selected";
              }

              return (
                <Box
                  key={slot}
                  title={`${slot}h: ${cnt}`}
                  sx={{
                    flex: 1,
                    height: `${heightPct}%`,
                    bgcolor: barBg,
                    transition: "height 0.2s ease",
                  }}
                />
              );
            })}
          </Box>
        </Box>
      </Box>

      {/* Stack Section */}
      <Box>
        <Typography sx={{ fontWeight: 700, fontSize: "var(--lh-text-base)", mb: 1 }}>
          {t("admin.health.stack")}
        </Typography>
        <Box
          component="pre"
          sx={{
            m: 0,
            p: 2,
            bgcolor: (theme) => theme.palette.grey[900],
            color: "common.white",
            borderRadius: "var(--lh-radius-md)",
            fontFamily: "var(--font-mono)",
            fontSize: "var(--lh-text-2xs)",
            lineHeight: 1.6,
            overflow: "auto",
            maxHeight: 400,
          }}
        >
          {showLibraries
            ? data.latest?.stack || "—"
            : displayedLines.length > 0
              ? displayedLines.join("\n")
              : data.latest?.stack || "—"}
        </Box>

        {hiddenCount > 0 && (
          <Button
            size="small"
            variant="outlined"
            onClick={() => setShowLibraries((prev) => !prev)}
            sx={{
              mt: 1,
              fontSize: "var(--lh-text-xs)",
              py: 0.5,
              px: 1.5,
            }}
          >
            {showLibraries
              ? t("admin.health.hideLibraryLines", { count: hiddenCount })
              : t("admin.health.showLibraryLines", { count: hiddenCount })}
          </Button>
        )}

        <Typography sx={{ fontSize: "var(--lh-text-2xs)", color: "text.secondary", mt: 1 }}>
          {t("admin.health.stackFootnote")}
        </Typography>
      </Box>
    </Box>
  );
}
