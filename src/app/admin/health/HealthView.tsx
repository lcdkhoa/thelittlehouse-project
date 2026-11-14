"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Box, Button, CircularProgress } from "@mui/material";
import AdminPageHeader from "@/app/admin/components/AdminPageHeader";
import ModernAlert from "@/components/ModernAlert";
import { RotateRightIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { formatLastActive } from "@/lib/device-display";
import type { HealthSummary } from "@/lib/health";
import ErrorsTab from "./ErrorsTab";
import HealthOverviewTab from "./HealthOverviewTab";
import LogsTab from "./LogsTab";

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

export type HealthTab = "overview" | "errors" | "logs";

interface HealthViewProps {
  initialSummary: HealthSummary | null;
  version: string;
  uptimeSec: number;
  errorBadgeCount?: number;
  emptyReason?: "never" | "failing";
  lastFailedAt?: string;
}

export default function HealthView({
  initialSummary,
  version,
  uptimeSec: initialUptimeSec,
  errorBadgeCount,
  emptyReason = "never",
  lastFailedAt,
}: HealthViewProps) {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const snackbar = useSafeSnackbar();

  const [summary, setSummary] = useState<HealthSummary | null>(initialSummary);
  const [uptimeSec, setUptimeSec] = useState(initialUptimeSec);
  const [isChecking, setIsChecking] = useState(false);
  const [liveCheck, setLiveCheck] = useState<{
    checkedAt: string;
    db: { ok: boolean; ms: number | null };
    logDir: { ok: boolean };
  } | null>(null);

  const tabParam = searchParams?.get("tab");
  const parsedTab: HealthTab = tabParam === "errors" || tabParam === "logs" ? tabParam : "overview";

  const [activeTab, setActiveTab] = useState<HealthTab>(parsedTab);

  useEffect(() => {
    setActiveTab(parsedTab);
  }, [parsedTab]);

  const handleTabChange = (nextTab: HealthTab) => {
    setActiveTab(nextTab);
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    if (nextTab === "overview") {
      params.delete("tab");
    } else {
      params.set("tab", nextTab);
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  };

  const handleLiveCheck = async () => {
    setIsChecking(true);
    try {
      const res = await fetch("/api/admin/health/check", { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Check failed");
      }

      const {
        db,
        logDir,
        uptimeSec: newUptime,
        alertEmailsConfigured: checkAlertEmailsConfigured,
      } = json.data;
      if (typeof newUptime === "number") setUptimeSec(newUptime);

      if (!summary) {
        setLiveCheck({
          checkedAt: new Date().toISOString(),
          db,
          logDir,
        });
      } else {
        setSummary((prev) => {
          if (!prev) return null;

          const openIncidents = [...prev.openIncidents.filter((i) => i !== "db" && i !== "logdir")];
          if (!db.ok) openIncidents.push("db");
          if (!logDir.ok) openIncidents.push("logdir");

          return {
            ...prev,
            checkedAt: new Date().toISOString(),
            db,
            logDir,
            openIncidents,
            alertEmailsConfigured:
              typeof checkAlertEmailsConfigured === "boolean"
                ? checkAlertEmailsConfigured
                : prev.alertEmailsConfigured,
          };
        });
      }

      snackbar.success(t("admin.health.updateSuccess"));
    } catch {
      snackbar.error(t("admin.health.updateFailed"));
    } finally {
      setIsChecking(false);
    }
  };

  const formatHeaderTime = (iso: string) => {
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return iso;
      return formatLastActive(d, new Date(), locale === "vi" ? "vi" : "en", "Asia/Ho_Chi_Minh");
    } catch {
      return iso;
    }
  };

  const description = summary?.checkedAt
    ? t("admin.health.checkDescription", { time: formatHeaderTime(summary.checkedAt) })
    : t("admin.health.checkInterval");

  const effectiveErrorBadgeCount = errorBadgeCount ?? summary?.errors24h?.needsAttention ?? 0;

  return (
    <Box sx={{ p: { xs: 2, sm: 3 } }}>
      <AdminPageHeader
        title={t("admin.health.title")}
        description={description}
        breadcrumbs={[
          { label: t("admin.health.crumbSystem"), href: "/admin/audits" },
          { label: t("admin.health.title") },
        ]}
        actions={
          <Button
            variant="outlined"
            size="small"
            onClick={handleLiveCheck}
            disabled={isChecking}
            sx={{
              display: "inline-flex",
              gap: 0.75,
              alignItems: "center",
              fontSize: "var(--lh-text-xs)",
              fontWeight: 600,
            }}
          >
            {isChecking ? (
              <CircularProgress size={16} sx={{ mr: 0.5 }} />
            ) : (
              <RotateRightIcon size={16} />
            )}
            {t("admin.health.checkNow")}
          </Button>
        }
      />

      {/* 3 Tabs */}
      <Box
        component="div"
        role="tablist"
        aria-label={t("admin.health.title")}
        sx={{
          display: "flex",
          gap: 0.5,
          borderBottom: "1px solid",
          borderColor: "divider",
          mb: 2.5,
        }}
      >
        {/* Tab 1: Overview */}
        <Box
          component="button"
          type="button"
          role="tab"
          aria-selected={activeTab === "overview"}
          onClick={() => handleTabChange("overview")}
          sx={{
            border: "none",
            bgcolor: "transparent",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: 0.75,
            px: 1.5,
            py: 1,
            color: activeTab === "overview" ? "primary.main" : "text.secondary",
            fontWeight: activeTab === "overview" ? 700 : 500,
            fontSize: "var(--lh-text-sm)",
            borderBottom: activeTab === "overview" ? "2px solid" : "2px solid transparent",
            borderColor: activeTab === "overview" ? "primary.main" : "transparent",
            mb: "-1px",
            transition: "all 0.15s ease",
            "&:hover": {
              color: "primary.main",
            },
          }}
        >
          {t("admin.health.tabOverview")}
        </Box>

        {/* Tab 2: Errors */}
        <Box
          component="button"
          type="button"
          role="tab"
          aria-selected={activeTab === "errors"}
          onClick={() => handleTabChange("errors")}
          sx={{
            border: "none",
            bgcolor: "transparent",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: 0.75,
            px: 1.5,
            py: 1,
            color: activeTab === "errors" ? "primary.main" : "text.secondary",
            fontWeight: activeTab === "errors" ? 700 : 500,
            fontSize: "var(--lh-text-sm)",
            borderBottom: activeTab === "errors" ? "2px solid" : "2px solid transparent",
            borderColor: activeTab === "errors" ? "primary.main" : "transparent",
            mb: "-1px",
            transition: "all 0.15s ease",
            "&:hover": {
              color: "primary.main",
            },
          }}
        >
          {t("admin.health.tabErrors")}
          {effectiveErrorBadgeCount > 0 && (
            <Box
              component="span"
              sx={{
                fontSize: "var(--lh-text-2xs)",
                fontWeight: 700,
                bgcolor: "error.light",
                color: "error.dark",
                px: 0.85,
                py: 0.1,
                borderRadius: "var(--lh-radius-pill)",
                lineHeight: 1.4,
              }}
            >
              {effectiveErrorBadgeCount}
            </Box>
          )}
        </Box>

        {/* Tab 3: Logs */}
        <Box
          component="button"
          type="button"
          role="tab"
          aria-selected={activeTab === "logs"}
          onClick={() => handleTabChange("logs")}
          sx={{
            border: "none",
            bgcolor: "transparent",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: 0.75,
            px: 1.5,
            py: 1,
            color: activeTab === "logs" ? "primary.main" : "text.secondary",
            fontWeight: activeTab === "logs" ? 700 : 500,
            fontSize: "var(--lh-text-sm)",
            borderBottom: activeTab === "logs" ? "2px solid" : "2px solid transparent",
            borderColor: activeTab === "logs" ? "primary.main" : "transparent",
            mb: "-1px",
            transition: "all 0.15s ease",
            "&:hover": {
              color: "primary.main",
            },
          }}
        >
          {t("admin.health.tabLogs")}
        </Box>
      </Box>

      {/* Tab Panels */}
      {activeTab === "overview" && (
        <>
          {!summary && liveCheck && (
            <ModernAlert
              severity={liveCheck.db.ok && liveCheck.logDir.ok ? "success" : "error"}
              sx={{ mb: 2 }}
            >
              {t("admin.health.liveCheckResult", {
                time: new Intl.DateTimeFormat("en-GB", {
                  timeZone: "Asia/Ho_Chi_Minh",
                  hour: "2-digit",
                  minute: "2-digit",
                  hourCycle: "h23",
                }).format(new Date(liveCheck.checkedAt)),
                dbStatus: liveCheck.db.ok
                  ? t("admin.health.liveCheckDbOk")
                  : t("admin.health.liveCheckDbFail"),
                ms: liveCheck.db.ms != null ? `${liveCheck.db.ms} ms` : "—",
                logStatus: liveCheck.logDir.ok
                  ? t("admin.health.liveCheckLogOk")
                  : t("admin.health.liveCheckLogFail"),
              })}
            </ModernAlert>
          )}
          <HealthOverviewTab
            summary={summary}
            version={version}
            uptimeSec={uptimeSec}
            emptyReason={emptyReason}
            lastFailedAt={lastFailedAt}
          />
        </>
      )}
      {activeTab === "errors" && <ErrorsTab />}
      {activeTab === "logs" && <LogsTab />}
    </Box>
  );
}
