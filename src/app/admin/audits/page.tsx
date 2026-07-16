"use client";

import { useEffect, useRef, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Box, CircularProgress, MenuItem, Stack } from "@mui/material";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import ModernAlert from "@/components/ModernAlert";
import ModernDateTimePicker, { type DateRange } from "@/components/ModernDateTimePicker";
import ModernTextField from "@/components/ModernTextField";
import ModernPanel from "@/components/ModernPanel";
import { parsePageSize } from "@/components/ModernTable";
import { useTranslation } from "@/contexts/LocaleContext";
import { ADMIN_AUDIT_ACTIONS, actionLabelKey } from "@/configs/admin-audit-actions";
import AuditLogsTable, { type AuditLogRow } from "./AuditLogsTable";

// Translate a date-preset + custom range into ISO from/to bounds (local-day
// boundaries), matching the pattern used on /admin/orders.
function computeDateRange(
  preset: string,
  startDate: string,
  endDate: string,
): { from?: string; to?: string } {
  const startOfDay = (d: Date) => {
    const r = new Date(d);
    r.setHours(0, 0, 0, 0);
    return r;
  };
  const endOfDay = (d: Date) => {
    const r = new Date(d);
    r.setHours(23, 59, 59, 999);
    return r;
  };
  const now = new Date();
  switch (preset) {
    case "today":
      return { from: startOfDay(now).toISOString(), to: endOfDay(now).toISOString() };
    case "yesterday": {
      const y = new Date(now);
      y.setDate(now.getDate() - 1);
      return { from: startOfDay(y).toISOString(), to: endOfDay(y).toISOString() };
    }
    case "7days": {
      const b = new Date(now);
      b.setDate(now.getDate() - 7);
      return { from: startOfDay(b).toISOString() };
    }
    case "30days": {
      const b = new Date(now);
      b.setDate(now.getDate() - 30);
      return { from: startOfDay(b).toISOString() };
    }
    case "custom":
      return {
        from: startDate ? startOfDay(new Date(startDate)).toISOString() : undefined,
        to: endDate ? endOfDay(new Date(endDate)).toISOString() : undefined,
      };
    default:
      return {};
  }
}

function AdminAuditsInner() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [actionFilter, setActionFilter] = useState("");
  const [actor, setActor] = useState("");
  const [debouncedActor, setDebouncedActor] = useState("");
  const [datePreset, setDatePreset] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  useEffect(() => {
    const id = setTimeout(() => setDebouncedActor(actor.trim()), 350);
    return () => clearTimeout(id);
  }, [actor]);

  const pageSize = parsePageSize(searchParams.get("pageSize"));
  const currentPage = Math.max(1, Number(searchParams.get("page")) || 1);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        params.set("page", String(currentPage));
        params.set("pageSize", String(pageSize));
        if (actionFilter) params.set("action", actionFilter);
        if (debouncedActor) params.set("actor", debouncedActor);
        const range = computeDateRange(datePreset, startDate, endDate);
        if (range.from) params.set("from", range.from);
        if (range.to) params.set("to", range.to);

        const res = await fetch(`/api/admin/audit-logs?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("fetch failed");
        const json = await res.json();
        if (!active) return;
        if (!json.success) throw new Error(json.error || "fetch failed");
        setLogs(json.data.logs);
        setTotal(json.data.total);
      } catch (err: unknown) {
        if (!active || (err instanceof DOMException && err.name === "AbortError")) return;
        setError(t("errors.generic"));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [currentPage, pageSize, actionFilter, debouncedActor, datePreset, startDate, endDate, t]);

  // When a filter changes, jump back to page 1 so results aren't hidden on a
  // now-out-of-range page.
  const filterSig = `${actionFilter}|${debouncedActor}|${datePreset}|${startDate}|${endDate}`;
  const prevFilterSig = useRef(filterSig);
  useEffect(() => {
    if (prevFilterSig.current === filterSig) return;
    prevFilterSig.current = filterSig;
    const params = new URLSearchParams(window.location.search);
    if ((params.get("page") ?? "1") !== "1") {
      params.set("page", "1");
      router.replace(`/admin/audits?${params.toString()}`);
    }
  }, [filterSig, router]);

  const tableParams: Record<string, string> = {};
  if (actionFilter) tableParams.action = actionFilter;
  if (debouncedActor) tableParams.actor = debouncedActor;

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("admin.audits.title")} subtitle={t("admin.audits.subtitle")} />

      {error && (
        <ModernAlert severity="error" sx={{ mb: 3 }}>
          {error}
        </ModernAlert>
      )}

      <ModernPanel
        title={t("common.list")}
        count={total}
        bodyPadding={false}
        toolbar={
          <Stack spacing={1.5}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
              <ModernTextField
                kind="search"
                placeholder={t("admin.audits.actorPlaceholder")}
                value={actor}
                onChange={(e) => setActor(e.target.value)}
                onClear={() => setActor("")}
                size="small"
                sx={{ flex: 1 }}
              />
              <ModernTextField
                select
                label={t("admin.audits.actionFilter")}
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                size="small"
                sx={{ minWidth: 200 }}
              >
                <MenuItem value="">{t("admin.audits.allActions")}</MenuItem>
                {ADMIN_AUDIT_ACTIONS.map((action) => (
                  <MenuItem key={action} value={action}>
                    {t(`admin.audits.actionLabels.${actionLabelKey(action)}`)}
                  </MenuItem>
                ))}
              </ModernTextField>
              <ModernTextField
                select
                label={t("admin.audits.dateFilter")}
                value={datePreset}
                onChange={(e) => setDatePreset(e.target.value)}
                size="small"
                sx={{ minWidth: 160 }}
              >
                <MenuItem value="all">{t("admin.audits.datePresets.all")}</MenuItem>
                <MenuItem value="today">{t("admin.audits.datePresets.today")}</MenuItem>
                <MenuItem value="yesterday">{t("admin.audits.datePresets.yesterday")}</MenuItem>
                <MenuItem value="7days">{t("admin.audits.datePresets.last7days")}</MenuItem>
                <MenuItem value="30days">{t("admin.audits.datePresets.last30days")}</MenuItem>
                <MenuItem value="custom">{t("admin.audits.datePresets.custom")}</MenuItem>
              </ModernTextField>
            </Stack>

            {datePreset === "custom" && (
              <Box sx={{ width: 360, maxWidth: "100%" }}>
                <ModernDateTimePicker
                  mode="range"
                  size="small"
                  fullWidth
                  value={[
                    startDate ? new Date(`${startDate}T00:00:00`) : null,
                    endDate ? new Date(`${endDate}T00:00:00`) : null,
                  ]}
                  onChange={(v) => {
                    const [s, e] = v as DateRange;
                    const ymd = (d: Date | null) =>
                      d
                        ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
                            d.getDate(),
                          ).padStart(2, "0")}`
                        : "";
                    setStartDate(ymd(s));
                    setEndDate(ymd(e));
                  }}
                />
              </Box>
            )}
          </Stack>
        }
      >
        <AuditLogsTable
          logs={logs}
          page={currentPage}
          total={total}
          pageSize={pageSize}
          params={tableParams}
          loading={loading}
        />
      </ModernPanel>
    </PageContainer>
  );
}

export default function AdminAuditsPage() {
  return (
    <Suspense
      fallback={
        <PageContainer tier="wide">
          <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
            <CircularProgress />
          </Box>
        </PageContainer>
      }
    >
      <AdminAuditsInner />
    </Suspense>
  );
}
