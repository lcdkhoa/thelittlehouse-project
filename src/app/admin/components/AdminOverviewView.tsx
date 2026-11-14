"use client";

import { Box, Button, Typography } from "@mui/material";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AdminPageHeader from "./AdminPageHeader";
import TimeMargin from "./TimeMargin";
import { ArrowIcon, CheckCircleIcon, RotateRightIcon } from "@/components/icons";
import { actionLabelKey } from "@/configs/admin-audit-actions";
import { useTranslation } from "@/contexts/LocaleContext";
import type { AdminOverview, RecentSignup } from "@/lib/admin-overview";
import { SIGNAL_ORDER, type SignalKey } from "@/lib/admin-overview-core";
import { formatLastActive } from "@/lib/device-display";
import { bcp47 } from "@/utils/format";

function formatHeaderDate(
  generatedAt: string,
  locale: "vi" | "en",
  t: (key: string, values?: Record<string, string | number>) => string,
): string {
  const d = new Date(generatedAt);
  const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
  const loc = bcp47(locale);
  const weekday = new Intl.DateTimeFormat(loc, {
    weekday: "long",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(validDate);
  const date = new Intl.DateTimeFormat(loc, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(validDate);
  const time = new Intl.DateTimeFormat(loc, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(validDate);
  return t("admin.overview.updatedAt", { weekday, date, time });
}

function formatVNTime(
  isoStr: string | null | undefined,
  locale: "vi" | "en" = "vi",
  now: Date = new Date(),
): string {
  if (!isoStr) return "—";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "—";
  return formatLastActive(d, now, locale, "Asia/Ho_Chi_Minh");
}

const chipBaseSx = {
  display: "inline-flex",
  alignItems: "center",
  gap: 0.5,
  fontSize: "var(--lh-text-2xs)",
  fontWeight: 700,
  py: 0.25,
  px: 1,
  borderRadius: "var(--lh-radius-pill)",
  lineHeight: 1.3,
};

const cardBaseSx = {
  bgcolor: "background.paper",
  border: "1px solid",
  borderColor: "divider",
  borderRadius: "var(--lh-radius-md)",
  p: 2.25,
};

export default function AdminOverviewView({ data }: { data: AdminOverview }) {
  const router = useRouter();
  const { t, locale } = useTranslation();
  const [formattedDate, setFormattedDate] = useState("");

  useEffect(() => {
    setFormattedDate(formatHeaderDate(data.generatedAt, locale === "vi" ? "vi" : "en", t));
  }, [data.generatedAt, locale, t]);

  const signalMap = new Map(data.signals.map((s) => [s.key, s]));

  const renderSignupChips = (user: RecentSignup) => {
    const unverifiedDays = Math.max(
      0,
      Math.floor((Date.now() - new Date(user.createdAt).getTime()) / (24 * 60 * 60 * 1000)),
    );

    return (
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, mt: 0.5, alignItems: "center" }}>
        {/* Role chip */}
        {user.role === "teacher" ? (
          <Box
            component="span"
            sx={{
              ...chipBaseSx,
              bgcolor: "action.selected",
              color: "primary.main",
            }}
          >
            {t("admin.overview.role.teacher")}
          </Box>
        ) : user.role === "admin" ? (
          <Box
            component="span"
            sx={{
              ...chipBaseSx,
              bgcolor: "action.hover",
              color: "text.primary",
            }}
          >
            {t("admin.overview.role.admin")}
          </Box>
        ) : (
          <Box
            component="span"
            sx={{
              ...chipBaseSx,
              bgcolor: "action.hover",
              color: "text.secondary",
            }}
          >
            {t("admin.overview.role.student")}
          </Box>
        )}

        {/* Email verified chip */}
        {user.emailVerified ? (
          <Box
            component="span"
            sx={(theme) => {
              const p = (theme.vars || theme).palette;
              return {
                ...chipBaseSx,
                bgcolor: `rgba(${p.success.mainChannel} / 0.12)`,
                color: "success.main",
              };
            }}
          >
            {t("admin.overview.emailVerified")}
          </Box>
        ) : (
          <Box
            component="span"
            sx={(theme) => {
              const p = (theme.vars || theme).palette;
              return {
                ...chipBaseSx,
                bgcolor: `rgba(${p.warning.mainChannel} / 0.12)`,
                color: "warning.main",
              };
            }}
          >
            {t("admin.overview.unverifiedDays", { days: unverifiedDays })}
          </Box>
        )}

        {/* Role chosen chip */}
        {!user.roleChosen ? (
          <Box
            component="span"
            sx={(theme) => {
              const p = (theme.vars || theme).palette;
              return {
                ...chipBaseSx,
                bgcolor: `rgba(${p.warning.mainChannel} / 0.12)`,
                color: "warning.main",
              };
            }}
          >
            {t("admin.overview.roleNotChosen")}
          </Box>
        ) : null}

        {/* Teacher specific chips */}
        {user.role === "teacher" ? (
          <>
            {user.courseCount && user.courseCount > 0 ? (
              <Box
                component="span"
                sx={(theme) => {
                  const p = (theme.vars || theme).palette;
                  return {
                    ...chipBaseSx,
                    bgcolor: `rgba(${p.success.mainChannel} / 0.12)`,
                    color: "success.main",
                  };
                }}
              >
                {t("admin.overview.createdCourses", { count: user.courseCount })}
              </Box>
            ) : (
              <Box
                component="span"
                sx={{
                  ...chipBaseSx,
                  bgcolor: "action.hover",
                  color: "text.secondary",
                }}
              >
                {t("admin.overview.noCourses")}
              </Box>
            )}

            {user.hasPaid ? (
              <Box
                component="span"
                sx={(theme) => {
                  const p = (theme.vars || theme).palette;
                  return {
                    ...chipBaseSx,
                    bgcolor: `rgba(${p.success.mainChannel} / 0.12)`,
                    color: "success.main",
                  };
                }}
              >
                {t("admin.overview.hasPaid")}
              </Box>
            ) : (
              <Box
                component="span"
                sx={{
                  ...chipBaseSx,
                  bgcolor: "action.hover",
                  color: "text.secondary",
                }}
              >
                {t("admin.overview.noPaid")}
              </Box>
            )}
          </>
        ) : null}
      </Box>
    );
  };

  const getSignalMeta = (key: SignalKey) => {
    switch (key) {
      case "paidPastExpiry":
        return {
          label: t("admin.overview.signals.paidPastExpiry"),
          subtext: t("admin.overview.signals.paidPastExpiryDesc"),
        };
      case "stalePendingOrders":
        return {
          label: t("admin.overview.signals.stalePendingOrders"),
          subtext: null,
        };
      case "uploadStuck":
        return {
          label: t("admin.overview.signals.uploadStuck"),
          subtext: null,
        };
      case "transcriptIssues":
        return {
          label: t("admin.overview.signals.transcriptIssues"),
          subtext: null,
        };
      case "deviceOverLimit": {
        const top = data.deviceOverLimitTop ?? [];
        const subtext =
          top.length > 0 ? (
            <Box
              component="span"
              sx={{
                display: "inline-flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 0.5,
              }}
            >
              {top.slice(0, 5).map((user, idx) => (
                <Box
                  component="span"
                  key={user.id}
                  sx={{ display: "inline-flex", alignItems: "center" }}
                >
                  {idx > 0 ? (
                    <Box component="span" sx={{ mx: 0.5, color: "text.secondary" }}>
                      ·
                    </Box>
                  ) : null}
                  <Box
                    component={Link}
                    href={`/admin/users/${user.id}?tab=devices`}
                    sx={{
                      color: "primary.main",
                      fontWeight: 600,
                      textDecoration: "none",
                      "&:hover": { textDecoration: "underline" },
                    }}
                  >
                    {user.name || user.email}
                  </Box>
                  <Box component="span" sx={{ ml: 0.5, color: "text.secondary" }}>
                    · {t("admin.overview.signals.deviceCount", { count: user.deviceCount })}
                  </Box>
                </Box>
              ))}
            </Box>
          ) : null;
        return {
          label: t("admin.overview.signals.deviceOverLimit"),
          subtext,
        };
      }
      case "impersonation24h":
        return {
          label: t("admin.overview.signals.impersonation24h"),
          subtext: null,
        };
      case "unverified":
        return {
          label: t("admin.overview.signals.unverified"),
          subtext: null,
        };
      case "roleNotChosen":
        return {
          label: t("admin.overview.signals.roleNotChosen"),
          subtext: t("admin.overview.signals.roleNotChosenDesc"),
        };
      case "banned":
        return {
          label: t("admin.overview.signals.banned"),
          subtext: t("admin.overview.signals.bannedDesc"),
        };
    }
  };

  const hasTodo = data.todo.stalePendingOrders > 0 || data.todo.certRevocationsPending > 0;

  return (
    <Box sx={{ p: { xs: 2, sm: 3, md: 4 }, minWidth: 0 }}>
      {/* ── Top Header ── */}
      <AdminPageHeader
        title={t("admin.overview.today")}
        description={formattedDate}
        actions={
          <Button
            variant="outlined"
            size="small"
            onClick={() => router.refresh()}
            startIcon={<RotateRightIcon size={15} />}
            sx={{
              textTransform: "none",
              fontWeight: 600,
              fontSize: "var(--lh-text-sm)",
              color: "primary.main",
              borderColor: "divider",
              bgcolor: "background.paper",
              borderRadius: "var(--lh-radius-sm)",
              py: 0.8,
              px: 1.5,
              "&:hover": {
                bgcolor: "action.hover",
                borderColor: "divider",
              },
            }}
          >
            {t("admin.overview.refresh")}
          </Button>
        }
      />

      {/* ── KPI Grid ── */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2, minmax(0, 1fr))",
            md: "repeat(4, minmax(0, 1fr))",
          },
          gap: 0,
          mt: 2.75,
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: "var(--lh-radius-md)",
          overflow: "hidden",
        }}
      >
        {/* KPI 1 */}
        <Box
          sx={{
            p: "14px 18px",
            borderRight: { sm: "1px solid" },
            borderBottom: { xs: "1px solid", md: 0 },
            borderColor: "divider",
          }}
        >
          <Box sx={{ fontSize: "var(--lh-text-xs)", color: "text.secondary" }}>
            {t("admin.overview.kpi.signups7d")}
          </Box>
          <Box
            sx={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: (theme) => theme.typography.h4.fontSize,
              mt: 0.25,
              color: "text.primary",
              lineHeight: 1.2,
            }}
          >
            {data.kpis.signups7d.total}
          </Box>
          <Box sx={{ fontSize: "var(--lh-text-xs)", color: "text.secondary", mt: 0.5 }}>
            {t("admin.overview.kpi.roleBreakdown", {
              student: data.kpis.signups7d.student,
              teacher: data.kpis.signups7d.teacher,
            })}
          </Box>
        </Box>

        {/* KPI 2 */}
        <Box
          sx={{
            p: "14px 18px",
            borderRight: { md: "1px solid" },
            borderBottom: { xs: "1px solid", md: 0 },
            borderColor: "divider",
          }}
        >
          <Box sx={{ fontSize: "var(--lh-text-xs)", color: "text.secondary" }}>
            {t("admin.overview.kpi.signups30d")}
          </Box>
          <Box
            sx={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: (theme) => theme.typography.h4.fontSize,
              mt: 0.25,
              color: "text.primary",
              lineHeight: 1.2,
            }}
          >
            {data.kpis.signups30d.total}
          </Box>
          <Box sx={{ fontSize: "var(--lh-text-xs)", color: "text.secondary", mt: 0.5 }}>
            {t("admin.overview.kpi.roleBreakdown", {
              student: data.kpis.signups30d.student,
              teacher: data.kpis.signups30d.teacher,
            })}
            {data.kpis.demo30d > 0
              ? t("admin.overview.kpi.demoSuffix", { count: data.kpis.demo30d })
              : ""}
          </Box>
        </Box>

        {/* KPI 3 */}
        <Box
          sx={{
            p: "14px 18px",
            borderRight: { sm: "1px solid" },
            borderBottom: { xs: "1px solid", sm: 0 },
            borderColor: "divider",
          }}
        >
          <Box sx={{ fontSize: "var(--lh-text-xs)", color: "text.secondary" }}>
            {t("admin.overview.kpi.paid30d")}
          </Box>
          <Box
            sx={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: (theme) => theme.typography.h4.fontSize,
              mt: 0.25,
              color: "text.primary",
              lineHeight: 1.2,
            }}
          >
            {data.kpis.paid30d}
          </Box>
          <Box sx={{ fontSize: "var(--lh-text-xs)", color: "text.secondary", mt: 0.5 }}>
            {t("admin.overview.kpi.orderBreakdown", {
              canceled: data.kpis.canceled30d,
              pending: data.kpis.pendingOrders,
            })}
          </Box>
        </Box>

        {/* KPI 4 */}
        <Box sx={{ p: "14px 18px" }}>
          <Box sx={{ fontSize: "var(--lh-text-xs)", color: "text.secondary" }}>
            {t("admin.overview.kpi.totalUsers")}
          </Box>
          <Box
            sx={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: (theme) => theme.typography.h4.fontSize,
              mt: 0.25,
              color: "text.primary",
              lineHeight: 1.2,
            }}
          >
            {data.kpis.users}
          </Box>
          <Box sx={{ fontSize: "var(--lh-text-xs)", color: "text.secondary", mt: 0.5 }}>
            {t("admin.overview.kpi.courseCount", { count: data.kpis.courses })}
          </Box>
        </Box>
      </Box>

      {/* ── Main Two-Column Grid (responsive order on mobile) ── */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1.35fr) minmax(0, 1fr)" },
          gap: 2.75,
          mt: 3,
          alignItems: "start",
        }}
      >
        {/* Left Column Container */}
        <Box
          component="section"
          sx={{
            display: { xs: "contents", lg: "flex" },
            flexDirection: "column",
            gap: 2.75,
          }}
        >
          {/* 1. Recent Signups */}
          <Box sx={{ order: { xs: 3, lg: "unset" } }}>
            <Box
              component="h2"
              sx={{
                fontSize: "var(--lh-text-base)",
                fontWeight: 700,
                m: 0,
                mb: 0.5,
                display: "flex",
                gap: 1,
                alignItems: "center",
                color: "text.primary",
              }}
            >
              {t("admin.overview.recentSignups.title")}
              <Box
                component={Link}
                href="/admin/users"
                sx={{
                  ml: "auto",
                  fontSize: "var(--lh-text-xs)",
                  fontWeight: 600,
                  color: "primary.main",
                  display: "inline-flex",
                  gap: 0.6,
                  alignItems: "center",
                  textDecoration: "none",
                  "&:hover": { textDecoration: "underline" },
                }}
              >
                {t("admin.overview.viewAll")}
                <ArrowIcon size={14} />
              </Box>
            </Box>
            <Typography
              sx={{
                fontSize: "var(--lh-text-xs)",
                color: "text.secondary",
                m: 0,
                mb: 1.25,
              }}
            >
              {t("admin.overview.recentSignups.hint")}
            </Typography>

            {data.recentSignups.length === 0 ? (
              <Box
                sx={{
                  p: 2,
                  textAlign: "center",
                  color: "text.secondary",
                  fontSize: "var(--lh-text-sm)",
                  bgcolor: "background.paper",
                  borderRadius: "var(--lh-radius-md)",
                  border: "1px solid",
                  borderColor: "divider",
                }}
              >
                {t("admin.overview.recentSignups.empty")}
              </Box>
            ) : (
              <Box
                sx={{
                  bgcolor: "background.paper",
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: "var(--lh-radius-md)",
                  overflow: "hidden",
                }}
              >
                {data.recentSignups.map((user) => (
                  <Box
                    key={user.id}
                    component={Link}
                    href={`/admin/users/${user.id}`}
                    sx={{
                      display: "grid",
                      gridTemplateColumns: "118px minmax(0, 1fr) auto",
                      alignItems: "center",
                      borderBottom: "1px solid",
                      borderColor: "divider",
                      textDecoration: "none",
                      color: "inherit",
                      transition: (theme) => theme.transitions.create("background-color"),
                      "&:hover": {
                        bgcolor: "action.hover",
                      },
                      "&:last-child": {
                        borderBottom: 0,
                      },
                    }}
                  >
                    <Box
                      sx={{
                        alignSelf: "stretch",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "flex-end",
                        textAlign: "right",
                        py: 1.1,
                        pr: 1.5,
                        borderRight: "2px solid",
                        borderColor: "error.light",
                        width: 118,
                        flexShrink: 0,
                      }}
                    >
                      <TimeMargin at={user.createdAt} />
                    </Box>
                    <Box sx={{ py: 1.1, pl: 1.75, minWidth: 0 }}>
                      <Box sx={{ fontSize: "var(--lh-text-sm)", lineHeight: 1.4 }}>
                        <Box component="strong" sx={{ fontWeight: 600, color: "text.primary" }}>
                          {user.name || user.email}
                        </Box>
                        {user.name ? (
                          <Box
                            component="span"
                            sx={{
                              color: "text.secondary",
                              fontSize: "var(--lh-text-xs)",
                              ml: 0.5,
                            }}
                          >
                            · {user.email}
                          </Box>
                        ) : null}
                      </Box>
                      {renderSignupChips(user)}
                    </Box>
                    <Box sx={{ pl: 1.5, pr: 1.5, display: "flex", gap: 0.75 }} />
                  </Box>
                ))}
              </Box>
            )}
          </Box>

          {/* 2. Teacher Funnel */}
          <Box sx={{ order: { xs: 4, lg: "unset" } }}>
            <Box
              component="h2"
              sx={{
                fontSize: "var(--lh-text-base)",
                fontWeight: 700,
                m: 0,
                mb: 1,
                color: "text.primary",
              }}
            >
              {t("admin.overview.funnel.title")}
            </Box>
            <Box
              sx={{
                display: "flex",
                bgcolor: "background.paper",
                border: "1px solid",
                borderColor: "divider",
                borderRadius: "var(--lh-radius-md)",
                overflow: "hidden",
              }}
            >
              <Box
                sx={{
                  flex: 1,
                  py: 1.25,
                  px: 1.75,
                  borderRight: "1px solid",
                  borderColor: "divider",
                  fontSize: "var(--lh-text-xs)",
                  color: "text.secondary",
                }}
              >
                <Box
                  component="b"
                  sx={{
                    display: "block",
                    fontFamily: "var(--font-display)",
                    fontSize: "var(--lh-text-xl)",
                    fontWeight: 700,
                    color: "text.primary",
                    lineHeight: 1.2,
                    mb: 0.25,
                  }}
                >
                  {data.teacherFunnel30d.signedUp}
                </Box>
                {t("admin.overview.funnel.signedUp")}
              </Box>

              <Box
                sx={{
                  flex: 1,
                  py: 1.25,
                  px: 1.75,
                  borderRight: "1px solid",
                  borderColor: "divider",
                  fontSize: "var(--lh-text-xs)",
                  color: "text.secondary",
                }}
              >
                <Box
                  component="b"
                  sx={{
                    display: "block",
                    fontFamily: "var(--font-display)",
                    fontSize: "var(--lh-text-xl)",
                    fontWeight: 700,
                    color: "text.primary",
                    lineHeight: 1.2,
                    mb: 0.25,
                  }}
                >
                  {data.teacherFunnel30d.withCourse}
                </Box>
                {t("admin.overview.funnel.withCourse")}
              </Box>

              <Box
                sx={{
                  flex: 1,
                  py: 1.25,
                  px: 1.75,
                  fontSize: "var(--lh-text-xs)",
                  color: "text.secondary",
                }}
              >
                <Box
                  component="b"
                  sx={{
                    display: "block",
                    fontFamily: "var(--font-display)",
                    fontSize: "var(--lh-text-xl)",
                    fontWeight: 700,
                    color: "text.primary",
                    lineHeight: 1.2,
                    mb: 0.25,
                  }}
                >
                  {data.teacherFunnel30d.paid}
                </Box>
                {t("admin.overview.funnel.paid")}
              </Box>
            </Box>
          </Box>

          {/* 3. Recent Admin Actions */}
          <Box sx={{ order: { xs: 5, lg: "unset" } }}>
            <Box
              component="h2"
              sx={{
                fontSize: "var(--lh-text-base)",
                fontWeight: 700,
                m: 0,
                mb: 1,
                display: "flex",
                gap: 1,
                alignItems: "center",
                color: "text.primary",
              }}
            >
              {t("admin.overview.recentActions.title")}
              <Box
                component={Link}
                href="/admin/audits"
                sx={{
                  ml: "auto",
                  fontSize: "var(--lh-text-xs)",
                  fontWeight: 600,
                  color: "primary.main",
                  display: "inline-flex",
                  gap: 0.6,
                  alignItems: "center",
                  textDecoration: "none",
                  "&:hover": { textDecoration: "underline" },
                }}
              >
                {t("admin.overview.viewAudits")}
                <ArrowIcon size={14} />
              </Box>
            </Box>

            {data.recentAdminActions.length === 0 ? (
              <Box
                sx={{
                  p: 2,
                  textAlign: "center",
                  color: "text.secondary",
                  fontSize: "var(--lh-text-sm)",
                  bgcolor: "background.paper",
                  borderRadius: "var(--lh-radius-md)",
                  border: "1px solid",
                  borderColor: "divider",
                }}
              >
                {t("admin.overview.recentActions.empty")}
              </Box>
            ) : (
              <Box
                sx={{
                  bgcolor: "background.paper",
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: "var(--lh-radius-md)",
                  overflow: "hidden",
                }}
              >
                {data.recentAdminActions.map((action) => {
                  const key = actionLabelKey(action.action);
                  const labelKey = `admin.audits.actionLabels.${key}`;
                  const actionLabel = t(labelKey);
                  const displayAction = actionLabel === labelKey ? action.action : actionLabel;
                  const detail = action.targetLabel || action.actorEmail;

                  return (
                    <Box
                      key={action.id}
                      sx={{
                        display: "grid",
                        gridTemplateColumns: "118px minmax(0, 1fr) auto",
                        alignItems: "center",
                        borderBottom: "1px solid",
                        borderColor: "divider",
                        "&:last-child": {
                          borderBottom: 0,
                        },
                      }}
                    >
                      <Box
                        sx={{
                          alignSelf: "stretch",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "flex-end",
                          textAlign: "right",
                          py: 1.1,
                          pr: 1.5,
                          borderRight: "2px solid",
                          borderColor: "error.light",
                          width: 118,
                          flexShrink: 0,
                        }}
                      >
                        <TimeMargin at={action.createdAt} />
                      </Box>
                      <Box
                        sx={{
                          py: 1.1,
                          pl: 1.75,
                          minWidth: 0,
                          fontSize: "var(--lh-text-sm)",
                          lineHeight: 1.4,
                        }}
                      >
                        <Box component="span" sx={{ fontWeight: 600, color: "text.primary" }}>
                          {displayAction}
                        </Box>
                        {detail ? (
                          <Box
                            component="span"
                            sx={{
                              color: "text.secondary",
                              fontSize: "var(--lh-text-xs)",
                              ml: 0.5,
                            }}
                          >
                            · {detail}
                          </Box>
                        ) : null}
                      </Box>
                      <Box sx={{ pl: 1.5, pr: 1.5 }} />
                    </Box>
                  );
                })}
              </Box>
            )}
          </Box>
        </Box>

        {/* Right Column Container */}
        <Box
          component="aside"
          sx={{
            display: { xs: "contents", lg: "flex" },
            flexDirection: "column",
            gap: 2.75,
          }}
        >
          {/* 1. Todo Card (Cần xử lý) */}
          <Box sx={{ ...cardBaseSx, order: { xs: 1, lg: "unset" } }}>
            <Box
              component="h2"
              sx={{
                fontSize: "var(--lh-text-base)",
                fontWeight: 700,
                m: 0,
                mb: 0.5,
                color: "text.primary",
              }}
            >
              {t("admin.overview.todo.title")}
            </Box>
            <Typography
              sx={{
                fontSize: "var(--lh-text-xs)",
                color: "text.secondary",
                m: 0,
                mb: 1.5,
              }}
            >
              {t("admin.overview.todo.hint")}
            </Typography>

            {!hasTodo ? (
              <Box
                sx={{
                  display: "flex",
                  gap: 1.25,
                  alignItems: "center",
                  color: "success.main",
                  fontWeight: 600,
                  fontSize: "var(--lh-text-md)",
                  py: 1,
                }}
              >
                <CheckCircleIcon size={20} />
                {t("admin.overview.todo.allClear")}
              </Box>
            ) : (
              <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
                {data.todo.stalePendingOrders > 0 ? (
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 1.5,
                      py: 0.75,
                      borderBottom: "1px dashed",
                      borderColor: "divider",
                    }}
                  >
                    <Box sx={{ fontSize: "var(--lh-text-sm)", color: "text.primary" }}>
                      {t("admin.overview.todo.staleOrders", {
                        count: data.todo.stalePendingOrders,
                      })}
                    </Box>
                    <Button
                      component={Link}
                      href="/admin/orders"
                      variant="outlined"
                      size="small"
                      endIcon={<ArrowIcon size={14} />}
                      sx={{
                        textTransform: "none",
                        fontWeight: 600,
                        fontSize: "var(--lh-text-xs)",
                        color: "primary.main",
                        borderColor: "divider",
                        flexShrink: 0,
                      }}
                    >
                      {t("admin.overview.todo.goToOrders")}
                    </Button>
                  </Box>
                ) : null}

                {data.todo.certRevocationsPending > 0 ? (
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 1.5,
                      py: 0.75,
                      borderBottom: "1px dashed",
                      borderColor: "divider",
                    }}
                  >
                    <Box sx={{ fontSize: "var(--lh-text-sm)", color: "text.primary" }}>
                      {t("admin.overview.todo.certRevocations", {
                        count: data.todo.certRevocationsPending,
                      })}
                    </Box>
                    <Button
                      component={Link}
                      href="/admin/certificates"
                      variant="outlined"
                      size="small"
                      endIcon={<ArrowIcon size={14} />}
                      sx={{
                        textTransform: "none",
                        fontWeight: 600,
                        fontSize: "var(--lh-text-xs)",
                        color: "primary.main",
                        borderColor: "divider",
                        flexShrink: 0,
                      }}
                    >
                      {t("admin.overview.todo.goToCertificates")}
                    </Button>
                  </Box>
                ) : null}
              </Box>
            )}

            <Typography
              sx={{
                fontSize: "var(--lh-text-xs)",
                color: "text.secondary",
                mt: 1.5,
                lineHeight: 1.4,
              }}
            >
              {t("admin.overview.todo.hintFooter")}
            </Typography>
          </Box>

          {/* 2. Signals Card (Dấu hiệu bất thường) */}
          <Box sx={{ ...cardBaseSx, order: { xs: 2, lg: "unset" } }}>
            <Box
              component="h2"
              sx={{
                fontSize: "var(--lh-text-base)",
                fontWeight: 700,
                m: 0,
                mb: 0.5,
                color: "text.primary",
              }}
            >
              {t("admin.overview.signals.title")}
            </Box>
            <Typography
              sx={{
                fontSize: "var(--lh-text-xs)",
                color: "text.secondary",
                m: 0,
                mb: 1.25,
              }}
            >
              {t("admin.overview.signals.hint")}
            </Typography>

            <Box>
              {SIGNAL_ORDER.map((key) => {
                const signal = signalMap.get(key) ?? {
                  key,
                  count: 0,
                  tone: key === "banned" ? "info" : "ok",
                };
                const meta = getSignalMeta(key);

                return (
                  <Box
                    key={key}
                    data-testid={`signal-item-${key}`}
                    data-tone={signal.tone}
                    sx={{
                      display: "grid",
                      gridTemplateColumns: "14px minmax(0, 1fr) auto",
                      gap: 1.25,
                      alignItems: "center",
                      py: 1,
                      borderBottom: "1px dashed",
                      borderColor: "divider",
                      fontSize: "var(--lh-text-sm)",
                      "&:last-child": { borderBottom: 0 },
                    }}
                  >
                    <Box
                      component="span"
                      sx={{
                        width: 9,
                        height: 9,
                        borderRadius: "50%",
                        bgcolor:
                          signal.tone === "warn"
                            ? "warning.main"
                            : signal.tone === "info"
                              ? "info.main"
                              : "success.main",
                      }}
                    />
                    <Box sx={{ minWidth: 0 }}>
                      <Box component="span" sx={{ color: "text.primary", fontWeight: 500 }}>
                        {meta.label}
                      </Box>
                      {meta.subtext ? (
                        <Box
                          component="span"
                          sx={{
                            display: "block",
                            color: "text.secondary",
                            fontSize: "var(--lh-text-2xs)",
                            mt: 0.25,
                          }}
                        >
                          {meta.subtext}
                        </Box>
                      ) : null}
                    </Box>
                    <Box
                      component="span"
                      sx={{
                        fontWeight: 700,
                        fontSize: "var(--lh-text-sm)",
                        color: "text.primary",
                        pl: 1,
                      }}
                    >
                      {signal.count}
                    </Box>
                  </Box>
                );
              })}
            </Box>
          </Box>

          {/* 3. System Card (Hệ thống) */}
          <Box sx={{ ...cardBaseSx, order: { xs: 6, lg: "unset" } }}>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                mb: 0.5,
              }}
            >
              <Box
                component="h2"
                sx={{
                  fontSize: "var(--lh-text-base)",
                  fontWeight: 700,
                  m: 0,
                  color: "text.primary",
                }}
              >
                {t("admin.overview.system.title")}
              </Box>
              <Box
                component={Link}
                href="/admin/health"
                sx={{
                  fontSize: "var(--lh-text-xs)",
                  fontWeight: 600,
                  color: "primary.main",
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 0.5,
                  "&:hover": { textDecoration: "underline" },
                }}
              >
                {t("admin.overview.system.link")} →
              </Box>
            </Box>

            {data.system ? (
              <>
                <Typography
                  sx={{
                    fontSize: "var(--lh-text-xs)",
                    color: "text.secondary",
                    m: 0,
                    mb: 1.25,
                  }}
                >
                  {t("admin.overview.system.checkedAt", {
                    time: formatVNTime(data.system.checkedAt, locale === "vi" ? "vi" : "en"),
                  })}
                </Typography>

                <Box>
                  {/* Line 1: DB, log directory, alert emails */}
                  {(() => {
                    const dbOk = Boolean(data.system.db?.ok);
                    const logDirOk = Boolean(data.system.logDir?.ok);
                    const alertEmailsOk = Boolean(data.system.alertEmailsConfigured);
                    const infraOk = dbOk && logDirOk && alertEmailsOk;

                    const brokenParts: string[] = [];
                    if (!dbOk) brokenParts.push(t("admin.overview.system.brokenDb"));
                    if (!logDirOk) brokenParts.push(t("admin.overview.system.brokenLogDir"));
                    if (!alertEmailsOk)
                      brokenParts.push(t("admin.overview.system.brokenAlertEmails"));

                    return (
                      <Box
                        sx={{
                          display: "grid",
                          gridTemplateColumns: "14px minmax(0, 1fr) auto",
                          gap: 1.25,
                          alignItems: "center",
                          py: 1,
                          borderBottom: "1px dashed",
                          borderColor: "divider",
                          fontSize: "var(--lh-text-sm)",
                        }}
                      >
                        <Box
                          component="span"
                          sx={{
                            width: 9,
                            height: 9,
                            borderRadius: "50%",
                            bgcolor: infraOk ? "success.main" : "error.main",
                          }}
                        />
                        <Box sx={{ minWidth: 0 }}>
                          <Box component="span" sx={{ color: "text.primary", fontWeight: 500 }}>
                            {t("admin.overview.system.infraLabel")}
                          </Box>
                          {brokenParts.length > 0 ? (
                            <Box
                              component="span"
                              sx={{
                                display: "block",
                                color: "text.secondary",
                                fontSize: "var(--lh-text-2xs)",
                                mt: 0.25,
                              }}
                            >
                              {brokenParts.join(" · ")}
                            </Box>
                          ) : null}
                        </Box>
                        <Box
                          component="span"
                          sx={{
                            fontWeight: 700,
                            fontSize: "var(--lh-text-sm)",
                            color: "text.primary",
                            pl: 1,
                          }}
                        >
                          {infraOk
                            ? t("admin.overview.system.infraOk")
                            : t("admin.overview.system.infraIssue")}
                        </Box>
                      </Box>
                    );
                  })()}

                  {/* Line 2: Cron failed / overdue */}
                  {(() => {
                    const brokenCrons = (data.system.crons ?? []).filter(
                      (c) => c.state === "failed" || c.state === "overdue" || c.state === "hung",
                    );
                    const hasBroken = brokenCrons.length > 0;
                    const brokenDetails = brokenCrons.map((c) => {
                      const stateLabel =
                        c.state === "failed"
                          ? t("admin.health.cronState.failed")
                          : c.state === "overdue"
                            ? t("admin.health.cronState.overdue")
                            : t("admin.health.cronState.hung");
                      return `${c.name} ${stateLabel.toLowerCase()}`;
                    });

                    return (
                      <Box
                        sx={{
                          display: "grid",
                          gridTemplateColumns: "14px minmax(0, 1fr) auto",
                          gap: 1.25,
                          alignItems: "center",
                          py: 1,
                          borderBottom: "1px dashed",
                          borderColor: "divider",
                          fontSize: "var(--lh-text-sm)",
                        }}
                      >
                        <Box
                          component="span"
                          sx={{
                            width: 9,
                            height: 9,
                            borderRadius: "50%",
                            bgcolor: hasBroken ? "error.main" : "success.main",
                          }}
                        />
                        <Box sx={{ minWidth: 0 }}>
                          <Box component="span" sx={{ color: "text.primary", fontWeight: 500 }}>
                            {t("admin.overview.system.cronLabel")}
                          </Box>
                          {brokenDetails.length > 0 ? (
                            <Box
                              component="span"
                              sx={{
                                display: "block",
                                color: "text.secondary",
                                fontSize: "var(--lh-text-2xs)",
                                mt: 0.25,
                              }}
                            >
                              {brokenDetails.join(" · ")}
                            </Box>
                          ) : null}
                        </Box>
                        <Box
                          component="span"
                          sx={{
                            fontWeight: 700,
                            fontSize: "var(--lh-text-sm)",
                            color: "text.primary",
                            pl: 1,
                          }}
                        >
                          {brokenCrons.length}
                        </Box>
                      </Box>
                    );
                  })()}

                  {/* Line 3: Errors to review */}
                  {(() => {
                    const needsAttentionCount = data.system.errors24h?.needsAttention ?? 0;
                    const regressedCount = data.system.errors24h?.regressed ?? 0;
                    const newCount = Math.max(0, needsAttentionCount - regressedCount);
                    const hasErrors = needsAttentionCount > 0;

                    return (
                      <Box
                        sx={{
                          display: "grid",
                          gridTemplateColumns: "14px minmax(0, 1fr) auto",
                          gap: 1.25,
                          alignItems: "center",
                          py: 1,
                          fontSize: "var(--lh-text-sm)",
                          borderBottom: 0,
                        }}
                      >
                        <Box
                          component="span"
                          sx={{
                            width: 9,
                            height: 9,
                            borderRadius: "50%",
                            bgcolor: hasErrors ? "warning.main" : "success.main",
                          }}
                        />
                        <Box sx={{ minWidth: 0 }}>
                          <Box component="span" sx={{ color: "text.primary", fontWeight: 500 }}>
                            {t("admin.overview.system.errorsLabel")}
                          </Box>
                          {hasErrors ? (
                            <Box
                              component="span"
                              sx={{
                                display: "block",
                                color: "text.secondary",
                                fontSize: "var(--lh-text-2xs)",
                                mt: 0.25,
                              }}
                            >
                              {t("admin.overview.system.errorsBreakdown", {
                                new: newCount,
                                regressed: regressedCount,
                              })}
                            </Box>
                          ) : null}
                        </Box>
                        <Box
                          component="span"
                          sx={{
                            fontWeight: 700,
                            fontSize: "var(--lh-text-sm)",
                            color: "text.primary",
                            pl: 1,
                          }}
                        >
                          {needsAttentionCount}
                        </Box>
                      </Box>
                    );
                  })()}
                </Box>
              </>
            ) : (
              <Box
                sx={{
                  color: "text.secondary",
                  fontSize: "var(--lh-text-sm)",
                  py: 1,
                }}
              >
                {t("admin.overview.system.unreadable")}
              </Box>
            )}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
