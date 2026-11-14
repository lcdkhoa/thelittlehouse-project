"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Box, Button, CircularProgress, Typography } from "@mui/material";
import ActiveFilterChips from "@/app/admin/components/ActiveFilterChips";
import AdminEmptyState from "@/app/admin/components/AdminEmptyState";
import { RotateRightIcon } from "@/components/icons";
import ModernFilter, { type FilterGroup } from "@/components/ModernFilter";
import ModernSearchBar from "@/components/ModernSearchBar";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import type { FilterValues } from "@/lib/filter-params";
import type { LogLevelFilter } from "@/lib/observability/log-reader";
import type { LogLine } from "@/lib/observability/types";
import { maskStackLines } from "./health-helpers";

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

type TimeRange = "1h" | "24h" | "7d" | "all";

function formatLogTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const timeStr = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(d);
    const ms = String(d.getMilliseconds()).padStart(3, "0");
    return `${timeStr}.${ms}`;
  } catch {
    return iso;
  }
}

export default function LogsTab() {
  const { t } = useTranslation();
  const snackbar = useSafeSnackbar();
  const searchInputId = useId();

  const [level, setLevel] = useState<LogLevelFilter>("info");
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<FilterValues>({});
  const [lines, setLines] = useState<LogLine[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const [showLibraryStack, setShowLibraryStack] = useState<Record<number, boolean>>({});
  const [debouncedQ, setDebouncedQ] = useState("");
  const requestIdRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQ(q), 300);
    return () => clearTimeout(timer);
  }, [q]);

  const filterConfig: FilterGroup[] = [
    {
      name: "range",
      label: t("admin.health.rangeFilter"),
      type: "single",
      options: [
        { value: "1h", label: t("admin.health.range1h") },
        { value: "24h", label: t("admin.health.range24h") },
        { value: "7d", label: t("admin.health.range7d") },
      ],
    },
  ];

  const rangeVal =
    Array.isArray(filters.range) && filters.range.length > 0
      ? filters.range[0]
      : typeof filters.range === "string"
        ? filters.range
        : "";
  const range: TimeRange =
    rangeVal === "1h" || rangeVal === "24h" || rangeVal === "7d" ? rangeVal : "all";

  const computeFromDate = useCallback((r: TimeRange): string | undefined => {
    const now = Date.now();
    if (r === "1h") return new Date(now - 3600 * 1000).toISOString();
    if (r === "24h") return new Date(now - 24 * 3600 * 1000).toISOString();
    if (r === "7d") return new Date(now - 7 * 24 * 3600 * 1000).toISOString();
    return undefined;
  }, []);

  const fetchLogs = useCallback(
    async (cursor: string | null = null, append = false) => {
      const requestId = ++requestIdRef.current;
      if (append) setLoadingOlder(true);
      else setLoading(true);

      try {
        const params = new URLSearchParams();
        if (level !== "info") params.set("level", level);
        if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
        const fromIso = computeFromDate(range);
        if (fromIso) params.set("from", fromIso);
        if (cursor) params.set("cursor", cursor);

        const qs = params.toString();
        const res = await fetch(`/api/admin/health/logs${qs ? `?${qs}` : ""}`);
        if (requestId !== requestIdRef.current) return;
        const data = await res.json();
        if (requestId !== requestIdRef.current) return;
        if (!res.ok || !data.success) {
          throw new Error(data.error || "Failed to fetch logs");
        }

        const newItems: LogLine[] = data.data.items || [];
        setNextCursor(data.data.nextCursor ?? null);
        if (append) {
          setLines((prev) => [...prev, ...newItems]);
        } else {
          setLines(newItems);
          setExpandedIndex(null);
        }
      } catch {
        if (requestId !== requestIdRef.current) return;
        snackbar.error(t("admin.health.updateFailed"));
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
          setLoadingOlder(false);
        }
      }
    },
    [level, debouncedQ, range, computeFromDate, snackbar, t],
  );

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleLoadOlder = () => {
    if (nextCursor) {
      fetchLogs(nextCursor, true);
    }
  };

  const levelOptions: Array<{ key: LogLevelFilter; label: string }> = [
    { key: "all", label: t("admin.health.filterLevelAll") },
    { key: "info", label: t("admin.health.filterLevelInfo") },
    { key: "warn", label: t("admin.health.filterLevelWarn") },
    { key: "error", label: t("admin.health.filterLevelError") },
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
        {/* Level buttons */}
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
          {levelOptions.map((opt, idx) => {
            const active = level === opt.key;
            return (
              <Box
                key={opt.key}
                component="button"
                type="button"
                onClick={() => setLevel(opt.key)}
                sx={{
                  border: "none",
                  borderRight: idx < levelOptions.length - 1 ? "1px solid" : "none",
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
                {opt.label}
              </Box>
            );
          })}
        </Box>

        {/* Search Bar */}
        <ModernSearchBar
          id={searchInputId}
          aria-label={t("admin.health.searchLogsPlaceholder")}
          placeholder={t("admin.health.searchLogsPlaceholder")}
          value={q}
          onChange={setQ}
          onClear={() => {
            setQ("");
            setDebouncedQ("");
          }}
          width={240}
        />

        {/* Range filter */}
        <ModernFilter config={filterConfig} value={filters} onApply={setFilters} />
        <ActiveFilterChips config={filterConfig} value={filters} onApply={setFilters} />

        {/* Refresh button */}
        <Button
          size="small"
          variant="outlined"
          onClick={() => fetchLogs()}
          disabled={loading}
          sx={{
            ml: "auto",
            display: "inline-flex",
            gap: 0.75,
            alignItems: "center",
            fontSize: "var(--lh-text-xs)",
          }}
        >
          <RotateRightIcon size={16} />
          {t("admin.health.refresh")}
        </Button>
      </Box>

      {/* Logs View */}
      {lines.length === 0 && !loading ? (
        <AdminEmptyState
          message={t("admin.health.logsEmpty")}
          onClearFilters={
            q || level !== "info" || range !== "all"
              ? () => {
                  setQ("");
                  setDebouncedQ("");
                  setLevel("info");
                  setFilters({});
                }
              : undefined
          }
        />
      ) : (
        <Box
          sx={{
            bgcolor: "background.paper",
            border: "1px solid",
            borderColor: "divider",
            borderRadius: "var(--lh-radius-md)",
            overflow: "hidden",
            fontFamily: "var(--font-mono)",
            fontSize: "var(--lh-text-xs)",
          }}
        >
          {loading && lines.length === 0 ? (
            <Box sx={{ p: 6, display: "flex", justifyContent: "center" }}>
              <CircularProgress size={24} aria-label={t("common.loading")} />
            </Box>
          ) : (
            lines.map((line, idx) => {
              const isExpanded = expandedIndex === idx;
              const isWarn = line.level === "warn";
              const isErr = line.level === "error";

              let lvColor = "info.main";
              if (isErr) lvColor = "error.main";
              if (isWarn) lvColor = "warning.main";

              const contextObj: Record<string, unknown> = {};
              if (line.userId) contextObj.userId = line.userId;
              if (line.method) contextObj.method = line.method;
              if (line.route) contextObj.route = line.route;
              if (line.url) contextObj.url = line.url;
              if (line.status) contextObj.status = line.status;
              if (line.requestId) contextObj.requestId = line.requestId;
              if (line.version) contextObj.version = line.version;
              if (line.ua) contextObj.ua = line.ua;
              if (line.fields && Object.keys(line.fields).length > 0) {
                contextObj.fields = line.fields;
              }

              const { displayedLines, hiddenCount } = maskStackLines(line.stack);
              const isShowingLib = showLibraryStack[idx] ?? false;

              return (
                <Box
                  key={`${line.ts}-${idx}`}
                  sx={{ borderBottom: "1px solid", borderColor: "divider" }}
                >
                  {/* Line summary */}
                  <Box
                    component="div"
                    role="button"
                    tabIndex={0}
                    onClick={() => setExpandedIndex(isExpanded ? null : idx)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setExpandedIndex(isExpanded ? null : idx);
                      }
                    }}
                    sx={{
                      display: "grid",
                      gridTemplateColumns: {
                        xs: "112px 48px 72px minmax(0, 1fr)",
                        sm: "140px 60px 125px minmax(0, 1fr)",
                      },
                      alignItems: "center",
                      minHeight: 28,
                      fontFamily: "var(--font-mono)",
                      fontSize: "var(--lh-text-xs)",
                      bgcolor: (theme) => {
                        if (isExpanded) return "action.selected";
                        const p = (theme.vars || theme).palette;
                        if (isErr) return `rgba(${p.error.mainChannel} / 0.05)`;
                        if (isWarn) return `rgba(${p.warning.mainChannel} / 0.06)`;
                        return "transparent";
                      },
                      cursor: "pointer",
                      transition: "background-color 0.1s ease",
                      "&:hover": {
                        bgcolor: "action.hover",
                      },
                    }}
                  >
                    <Box
                      sx={{
                        py: 0.4,
                        px: 1.25,
                        textAlign: "right",
                        borderRight: "2px solid",
                        borderColor: "divider",
                        color: "text.secondary",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        fontFamily: "inherit",
                        fontSize: "inherit",
                      }}
                    >
                      {formatLogTime(line.ts)}
                    </Box>
                    <Box
                      sx={{
                        py: 0.4,
                        px: 1.25,
                        fontWeight: 700,
                        color: lvColor,
                        textTransform: "uppercase",
                        fontFamily: "inherit",
                        fontSize: "inherit",
                      }}
                    >
                      {line.level}
                    </Box>
                    <Box
                      sx={{
                        py: 0.4,
                        px: 1.25,
                        color: "text.secondary",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        fontFamily: "inherit",
                        fontSize: "inherit",
                      }}
                    >
                      {line.source}
                    </Box>
                    <Box
                      sx={{
                        py: 0.4,
                        px: 1.25,
                        color: "text.primary",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        fontFamily: "inherit",
                        fontSize: "inherit",
                      }}
                    >
                      {line.msg}
                    </Box>
                  </Box>

                  {/* Expanded JSON Context */}
                  {isExpanded && (
                    <Box
                      sx={{
                        p: 2,
                        pl: { xs: 2, sm: 8 },
                        bgcolor: "action.hover",
                        borderTop: "1px dashed",
                        borderColor: "divider",
                      }}
                    >
                      <Box
                        component="pre"
                        sx={{
                          m: 0,
                          fontFamily: "var(--font-mono)",
                          fontSize: "var(--lh-text-xs)",
                          whiteSpace: "pre-wrap",
                          wordBreak: "break-all",
                          color: "text.primary",
                        }}
                      >
                        {JSON.stringify(contextObj, null, 2)}
                      </Box>

                      {/* Stack if present */}
                      {line.stack && (
                        <Box sx={{ mt: 1.5 }}>
                          <Typography
                            sx={{
                              fontWeight: 700,
                              fontSize: "var(--lh-text-2xs)",
                              color: "text.secondary",
                              mb: 0.5,
                            }}
                          >
                            Stack:
                          </Typography>
                          <Box
                            component="pre"
                            sx={{
                              m: 0,
                              p: 1.5,
                              bgcolor: (theme) => theme.palette.grey[900],
                              color: "common.white",
                              borderRadius: "var(--lh-radius-sm)",
                              fontFamily: "var(--font-mono)",
                              fontSize: "var(--lh-text-xs)",
                              whiteSpace: "pre-wrap",
                              wordBreak: "break-all",
                            }}
                          >
                            {isShowingLib ? line.stack : displayedLines.join("\n")}
                          </Box>
                          {hiddenCount > 0 && (
                            <Button
                              size="small"
                              onClick={() =>
                                setShowLibraryStack((prev) => ({
                                  ...prev,
                                  [idx]: !isShowingLib,
                                }))
                              }
                              sx={{
                                mt: 0.5,
                                fontSize: "var(--lh-text-2xs)",
                                py: 0.25,
                                px: 1,
                              }}
                            >
                              {isShowingLib
                                ? t("admin.health.hideLibraryLines", { count: hiddenCount })
                                : t("admin.health.showLibraryLines", { count: hiddenCount })}
                            </Button>
                          )}
                        </Box>
                      )}

                      {/* Deep links */}
                      <Box sx={{ mt: 1.5, display: "flex", gap: 2, alignItems: "center" }}>
                        {line.fp && (
                          <Box
                            component={Link}
                            href={`/admin/health/errors/${line.fp}`}
                            sx={{
                              color: "primary.main",
                              fontWeight: 600,
                              fontSize: "var(--lh-text-xs)",
                              textDecoration: "none",
                              "&:hover": { textDecoration: "underline" },
                            }}
                          >
                            → {t("admin.health.openGroupedError")}
                          </Box>
                        )}
                        {line.requestId && (
                          <Box
                            component="button"
                            type="button"
                            onClick={() => {
                              setQ(line.requestId!);
                              setDebouncedQ(line.requestId!);
                            }}
                            sx={{
                              border: "none",
                              bgcolor: "transparent",
                              p: 0,
                              cursor: "pointer",
                              color: "primary.main",
                              fontWeight: 600,
                              fontSize: "var(--lh-text-xs)",
                              "&:hover": { textDecoration: "underline" },
                            }}
                          >
                            → {t("admin.health.filterByRequestId", { id: line.requestId })}
                          </Box>
                        )}
                      </Box>
                    </Box>
                  )}
                </Box>
              );
            })
          )}

          {/* Load older button */}
          {nextCursor && (
            <Box sx={{ p: 1.5, textAlign: "center" }}>
              <Button
                variant="outlined"
                size="small"
                onClick={handleLoadOlder}
                disabled={loadingOlder}
                sx={{ fontSize: "var(--lh-text-xs)" }}
              >
                {loadingOlder ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
                {t("admin.health.loadOlder")}
              </Button>
            </Box>
          )}
        </Box>
      )}

      {/* Footnote */}
      <Typography sx={{ fontSize: "var(--lh-text-2xs)", color: "text.secondary", mt: 0.5 }}>
        {t("admin.health.logsFootnote")}
      </Typography>
    </Box>
  );
}
