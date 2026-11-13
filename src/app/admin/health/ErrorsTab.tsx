"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Box,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import ActiveFilterChips from "@/app/admin/components/ActiveFilterChips";
import AdminEmptyState from "@/app/admin/components/AdminEmptyState";
import RowActionsMenu, { type RowAction } from "@/app/admin/components/RowActionsMenu";
import TimeMargin, { timeMarginCellSx } from "@/app/admin/components/TimeMargin";
import { adminTableSx } from "@/app/admin/components/table-sx";
import { CheckIcon, RestoreIcon, XIcon } from "@/components/icons";
import ModernChip from "@/components/ModernChip";
import ModernFilter, { type FilterGroup } from "@/components/ModernFilter";
import ModernSearchBar from "@/components/ModernSearchBar";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import type { DisplayStatus } from "@/lib/observability/issue-status";
import type { ErrorGroup } from "@/lib/observability/log-reader";
import type { FilterValues } from "@/lib/filter-params";
import { formatLastActive } from "@/lib/device-display";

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

type QuickStatus = "attention" | "resolved" | "ignored" | "all";

export type ErrorItem = Omit<ErrorGroup, "status"> & { status: DisplayStatus };

interface Counts {
  attention: number;
  resolved: number;
  ignored: number;
  all: number;
}

export default function ErrorsTab() {
  const { t, locale } = useTranslation();
  const snackbar = useSafeSnackbar();
  const searchInputId = useId();

  const [status, setStatus] = useState<QuickStatus>("attention");
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<FilterValues>({});
  const [items, setItems] = useState<ErrorItem[]>([]);
  const [counts, setCounts] = useState<Counts>({ attention: 0, resolved: 0, ignored: 0, all: 0 });
  const [loading, setLoading] = useState(true);
  const [debouncedQ, setDebouncedQ] = useState("");
  const requestIdRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQ(q), 300);
    return () => clearTimeout(timer);
  }, [q]);

  const filterConfig: FilterGroup[] = [
    {
      name: "source",
      label: t("admin.health.sourceFilter"),
      type: "single",
      options: [
        { value: "api", label: t("admin.health.sources.api") },
        { value: "render", label: t("admin.health.sources.render") },
        { value: "cron", label: t("admin.health.sources.cron") },
        { value: "email", label: t("admin.health.sources.email") },
        { value: "auth", label: t("admin.health.sources.auth") },
        { value: "payment", label: t("admin.health.sources.payment") },
        { value: "admin", label: t("admin.health.sources.admin") },
      ],
    },
  ];

  const sourceVal = typeof filters.source === "string" ? filters.source : "";

  const fetchErrors = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (status !== "attention") params.set("status", status);
      if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
      if (sourceVal) params.set("source", sourceVal);

      const qs = params.toString();
      const res = await fetch(`/api/admin/health/errors${qs ? `?${qs}` : ""}`);
      if (requestId !== requestIdRef.current) return;
      const data = await res.json();
      if (requestId !== requestIdRef.current) return;
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to load errors");
      }
      setItems(data.data.items || []);
      setCounts(data.data.counts || { attention: 0, resolved: 0, ignored: 0, all: 0 });
    } catch {
      if (requestId !== requestIdRef.current) return;
      snackbar.error(t("admin.health.updateFailed"));
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [status, debouncedQ, sourceVal, snackbar, t]);

  useEffect(() => {
    fetchErrors();
  }, [fetchErrors]);

  const handlePatchStatus = async (fp: string, nextStatus: "RESOLVED" | "IGNORED" | "OPEN") => {
    try {
      const res = await fetch(`/api/admin/health/errors/${fp}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to update status");
      }

      snackbar.success(t("admin.health.updateSuccess"));
      // Refresh list and counts
      fetchErrors();
    } catch {
      snackbar.error(t("admin.health.updateFailed"));
    }
  };

  const renderSourceChip = (group: ErrorItem) => {
    const label =
      group.source === "api"
        ? `API · ${group.latest?.status ?? 500}`
        : t(`admin.health.sources.${group.source}`);

    return (
      <ModernChip
        tone="neutral"
        label={label}
        sx={{
          fontWeight: 700,
          fontSize: "var(--lh-text-2xs)",
          borderRadius: "var(--lh-radius-pill)",
        }}
      />
    );
  };

  const renderStatusChip = (st: DisplayStatus) => {
    const statusMap: Record<
      DisplayStatus,
      { tone: "error" | "warning" | "success" | "neutral"; labelKey: string }
    > = {
      new: { tone: "error", labelKey: "admin.health.statusNew" },
      regressed: { tone: "warning", labelKey: "admin.health.statusRegressed" },
      resolved: { tone: "success", labelKey: "admin.health.filterResolved" },
      ignored: { tone: "neutral", labelKey: "admin.health.filterIgnored" },
    };
    const { tone, labelKey } = statusMap[st] ?? statusMap.new;
    return (
      <ModernChip
        tone={tone}
        label={t(labelKey)}
        sx={{
          fontWeight: 700,
          fontSize: "var(--lh-text-2xs)",
          borderRadius: "var(--lh-radius-pill)",
        }}
      />
    );
  };

  const quickButtons: Array<{ key: QuickStatus; label: string }> = [
    { key: "attention", label: `${t("admin.health.filterAttention")} · ${counts.attention}` },
    { key: "resolved", label: `${t("admin.health.filterResolved")} · ${counts.resolved}` },
    { key: "ignored", label: `${t("admin.health.filterIgnored")} · ${counts.ignored}` },
    { key: "all", label: t("admin.health.filterAll") },
  ];

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
      {/* Toolbar */}
      <Box
        sx={{
          display: "flex",
          gap: 1.25,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        {/* Segmented quick status buttons */}
        <Box
          sx={{
            display: "inline-flex",
            border: "1px solid",
            borderColor: "divider",
            borderRadius: "var(--lh-radius-sm)",
            overflow: "hidden",
            bgcolor: "background.paper",
          }}
        >
          {quickButtons.map((btn, idx) => {
            const active = status === btn.key;
            return (
              <Box
                key={btn.key}
                component="button"
                type="button"
                onClick={() => setStatus(btn.key)}
                sx={{
                  border: "none",
                  borderRight: idx < quickButtons.length - 1 ? "1px solid" : "none",
                  borderColor: "divider",
                  bgcolor: active ? "action.selected" : "transparent",
                  color: active ? "primary.main" : "text.secondary",
                  fontWeight: active ? 700 : 500,
                  fontSize: "var(--lh-text-xs)",
                  px: 1.5,
                  py: 0.85,
                  cursor: "pointer",
                  transition: "background-color 0.15s ease",
                  "&:hover": {
                    bgcolor: active ? "action.selected" : "action.hover",
                  },
                }}
              >
                {btn.label}
              </Box>
            );
          })}
        </Box>

        {/* Search Bar */}
        <ModernSearchBar
          id={searchInputId}
          aria-label={t("admin.health.searchErrorsPlaceholder")}
          placeholder={t("admin.health.searchErrorsPlaceholder")}
          value={q}
          onChange={setQ}
          onClear={() => {
            setQ("");
            setDebouncedQ("");
          }}
          width={240}
        />

        {/* Source Filter */}
        <ModernFilter config={filterConfig} value={filters} onApply={setFilters} />
        <ActiveFilterChips config={filterConfig} value={filters} onApply={setFilters} />
      </Box>

      {/* Table / Empty State */}
      {items.length === 0 && !loading ? (
        <AdminEmptyState
          message={t("admin.health.errorsEmpty")}
          onClearFilters={
            q || sourceVal || status !== "attention"
              ? () => {
                  setQ("");
                  setDebouncedQ("");
                  setFilters({});
                  setStatus("attention");
                }
              : undefined
          }
        />
      ) : (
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
              minWidth: 700,
            }}
            aria-busy={loading}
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
                  {t("admin.health.colLastSeen")}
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
                  {t("admin.health.colError")}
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
                  {t("admin.health.colSource")}
                </TableCell>
                <TableCell
                  align="right"
                  sx={{
                    fontWeight: 700,
                    fontSize: "var(--lh-text-2xs)",
                    color: "text.secondary",
                    bgcolor: "action.hover",
                    py: 1.25,
                  }}
                >
                  {t("admin.health.colCount")}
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
                  {t("admin.health.colFirstSeen")}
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
                  {t("admin.health.colStatus")}
                </TableCell>
                <TableCell
                  align="right"
                  sx={{
                    width: "1%",
                    whiteSpace: "nowrap",
                    bgcolor: "action.hover",
                    py: 1.25,
                  }}
                />
              </TableRow>
            </TableHead>
            <TableBody sx={{ opacity: loading ? 0.6 : 1 }}>
              {loading && items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 6 }}>
                    <CircularProgress size={24} aria-label={t("common.loading")} />
                  </TableCell>
                </TableRow>
              ) : (
                items.map((group) => {
                  const actions: RowAction[] = [];
                  if (group.status !== "resolved") {
                    actions.push({
                      key: "resolve",
                      label: t("admin.health.actionMarkResolved"),
                      icon: <CheckIcon size={16} />,
                      onSelect: () => handlePatchStatus(group.fp, "RESOLVED"),
                    });
                  }
                  if (group.status !== "ignored") {
                    actions.push({
                      key: "ignore",
                      label: t("admin.health.actionMarkIgnored"),
                      icon: <XIcon size={16} />,
                      onSelect: () => handlePatchStatus(group.fp, "IGNORED"),
                    });
                  }
                  if (group.status === "resolved" || group.status === "ignored") {
                    actions.push({
                      key: "open",
                      label: t("admin.health.actionReopen"),
                      icon: <RestoreIcon size={16} />,
                      onSelect: () => handlePatchStatus(group.fp, "OPEN"),
                    });
                  }

                  const firstSeenDate = new Date(group.firstSeen);
                  const firstSeenFormatted = Number.isNaN(firstSeenDate.getTime())
                    ? group.firstSeen
                    : formatLastActive(firstSeenDate, new Date(), locale === "vi" ? "vi" : "en");
                  const firstSeenDisplay = group.firstSeenTruncated
                    ? t("admin.health.beforeDate", {
                        date: firstSeenFormatted,
                      })
                    : firstSeenFormatted;

                  return (
                    <TableRow key={group.fp} hover>
                      <TableCell sx={timeMarginCellSx}>
                        <TimeMargin at={group.lastSeen} />
                      </TableCell>
                      <TableCell>
                        <Typography
                          sx={{
                            fontWeight: 700,
                            fontSize: "var(--lh-text-xs)",
                            lineHeight: 1.4,
                          }}
                        >
                          {group.msg}
                        </Typography>
                        {group.route && (
                          <Typography
                            component="div"
                            sx={{
                              fontFamily: "var(--font-mono)",
                              fontSize: "var(--lh-text-2xs)",
                              color: "text.secondary",
                              mt: 0.25,
                            }}
                          >
                            {group.route}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>{renderSourceChip(group)}</TableCell>
                      <TableCell
                        align="right"
                        sx={{
                          fontWeight: 700,
                          fontVariantNumeric: "tabular-nums",
                          fontSize: "var(--lh-text-xs)",
                        }}
                      >
                        {group.count}
                      </TableCell>
                      <TableCell sx={{ fontSize: "var(--lh-text-xs)", color: "text.secondary" }}>
                        {firstSeenDisplay}
                      </TableCell>
                      <TableCell>{renderStatusChip(group.status)}</TableCell>
                      <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                        <RowActionsMenu
                          actions={actions}
                          viewHref={`/admin/health/errors/${group.fp}`}
                          viewLabel={t("admin.health.viewDetail")}
                          rowLabel={group.msg}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {/* Footnote */}
      <Typography sx={{ fontSize: "var(--lh-text-2xs)", color: "text.secondary", mt: 0.5 }}>
        {t("admin.health.errorsFootnote")}
      </Typography>
    </Box>
  );
}
