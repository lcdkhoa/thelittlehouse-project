"use client";

import { useState, useEffect } from "react";
import { Box, CircularProgress, Typography } from "@mui/material";
import ModernDialog from "@/components/ModernDialog";
import ModernButton from "@/components/ModernButton";
import { GraduationCapIcon, AlertIcon } from "@/components/icons";
import { radius } from "@/styles/brand.config";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useRouter } from "nextjs-toploader/app";

interface RoleSwitchModalProps {
  open: boolean;
  onClose: () => void;
  targetRole: "teacher" | "student";
}

export default function RoleSwitchModal({ open, onClose, targetRole }: RoleSwitchModalProps) {
  const { t } = useTranslation();
  const { refetchSession } = useAuth();
  const snackbar = useSnackbar();
  const router = useRouter();

  const [step, setStep] = useState<1 | 2>(1);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [stats, setStats] = useState<{ createdCoursesCount: number; classesCount: number }>({
    createdCoursesCount: 0,
    classesCount: 0,
  });
  const [countdown, setCountdown] = useState(10);

  useEffect(() => {
    if (!open) {
      setStep(1);
      setCountdown(10);
      setStatsLoaded(false);
      return;
    }

    if (targetRole === "student") {
      setLoadingStats(true);
      setStatsLoaded(false);
      fetch("/api/account/role-stats")
        .then((res) => res.json())
        .then((json) => {
          if (json.success && json.data) {
            setStats(json.data);
          }
        })
        .catch((err) => {
          // Log but don't swallow — stats stay at 0, so the modal will show
          // the no-data path. This is safe but suboptimal.
          console.error("[RoleSwitchModal] Failed to fetch role-stats:", err);
        })
        .finally(() => {
          setLoadingStats(false);
          setStatsLoaded(true);
        });
    } else {
      // Student → Teacher: no stats needed
      setStatsLoaded(true);
    }
  }, [open, targetRole]);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval>;
    if (open && step === 2 && countdown > 0) {
      timer = setInterval(() => {
        setCountdown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [open, step, countdown]);

  const hasData = stats.createdCoursesCount > 0 || stats.classesCount > 0;

  const handleConfirmRoleChange = async () => {
    setSubmitting(true);
    try {
      const res = await fetch("/api/account/role", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: targetRole }),
      });
      const json = await res.json();
      if (json.success) {
        await refetchSession();
        snackbar.success(
          targetRole === "teacher"
            ? t("account.roleSwitch.successTeacher")
            : t("account.roleSwitch.successStudent"),
        );
        onClose();
        router.push(targetRole === "teacher" ? "/teach" : "/courses");
        router.refresh();
      } else {
        snackbar.error(json.error || t("errors.generic"));
      }
    } catch {
      snackbar.error(t("errors.network"));
    } finally {
      setSubmitting(false);
    }
  };

  const isTeacherToStudentHasData = targetRole === "student" && hasData;

  const title =
    targetRole === "teacher" ? (
      t("account.roleSwitch.titleTeacher")
    ) : (
      <Box component="span" sx={{ color: "warning.main" }}>
        {step === 1
          ? t("account.roleSwitch.titleStudentStep1")
          : t("account.roleSwitch.titleStudentStep2")}
      </Box>
    );

  const icon =
    targetRole === "teacher" ? (
      <GraduationCapIcon size={22} />
    ) : (
      <AlertIcon size={22} sx={{ color: "warning.main" }} />
    );

  return (
    <ModernDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title={title}
      icon={icon}
      showClose={!submitting}
      maxWidth="sm"
    >
      <Box sx={{ py: 1 }}>
        {targetRole === "teacher" ? (
          <>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5, lineHeight: 1.6 }}>
              {t("account.roleSwitch.descTeacher")}
            </Typography>
            <Box sx={{ display: "flex", gap: 1.5, justifyContent: "flex-end", mt: 2 }}>
              <ModernButton
                buttonVariant="primary"
                onClick={handleConfirmRoleChange}
                loading={submitting}
              >
                {t("account.roleSwitch.confirmTeacher")}
              </ModernButton>
              <ModernButton buttonVariant="secondary" onClick={onClose} disabled={submitting}>
                {t("common.cancel")}
              </ModernButton>
            </Box>
          </>
        ) : !statsLoaded || loadingStats ? (
          /* ── Loading stats: don't show any action until we know whether the
             teacher has data or not — prevents the race where user clicks
             "Chuyển sang Học sinh" before the API responds ── */
          <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
            <CircularProgress size={28} />
          </Box>
        ) : (
          <>
            {step === 1 ? (
              <>
                {isTeacherToStudentHasData ? (
                  <Typography
                    sx={(theme) => {
                      const channel = (theme.vars || theme).palette.warning.mainChannel;
                      return {
                        mb: 2,
                        px: 2,
                        py: 1.5,
                        borderRadius: `${radius.sm}px`,
                        border: `1px solid rgba(${channel} / 0.3)`,
                        backgroundColor: `rgba(${channel} / 0.1)`,
                        color: "warning.dark",
                        fontSize: "0.875rem",
                        lineHeight: 1.5,
                      };
                    }}
                  >
                    {t("account.roleSwitch.warningHasData", {
                      courses: stats.createdCoursesCount,
                      classes: stats.classesCount,
                    })}
                  </Typography>
                ) : (
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mb: 2.5, lineHeight: 1.6 }}
                  >
                    {t("account.roleSwitch.descStudentNoData")}
                  </Typography>
                )}
                <Box sx={{ display: "flex", gap: 1.5, justifyContent: "flex-end", mt: 2 }}>
                  {isTeacherToStudentHasData ? (
                    <ModernButton
                      sx={(theme) => {
                        const p = (theme.vars || theme).palette;
                        return {
                          color: p.error.contrastText,
                          backgroundColor: p.error.main,
                          "&:hover": { backgroundColor: p.error.dark },
                        };
                      }}
                      onClick={() => setStep(2)}
                    >
                      {t("account.roleSwitch.nextStep")}
                    </ModernButton>
                  ) : (
                    <ModernButton
                      buttonVariant="primary"
                      onClick={handleConfirmRoleChange}
                      loading={submitting}
                    >
                      {t("account.roleSwitch.confirmStudent")}
                    </ModernButton>
                  )}
                  <ModernButton buttonVariant="secondary" onClick={onClose} disabled={submitting}>
                    {t("common.cancel")}
                  </ModernButton>
                </Box>
              </>
            ) : (
              <>
                <Typography
                  sx={(theme) => {
                    const channel = (theme.vars || theme).palette.warning.mainChannel;
                    return {
                      mb: 2,
                      px: 2,
                      py: 1.5,
                      borderRadius: `${radius.sm}px`,
                      border: `1px solid rgba(${channel} / 0.3)`,
                      backgroundColor: `rgba(${channel} / 0.1)`,
                      color: "warning.dark",
                      fontSize: "0.875rem",
                      lineHeight: 1.5,
                    };
                  }}
                >
                  {t("account.roleSwitch.warningHasData", {
                    courses: stats.createdCoursesCount,
                    classes: stats.classesCount,
                  })}
                </Typography>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mb: 2.5, lineHeight: 1.6 }}
                >
                  {t("account.roleSwitch.countdownDesc")}
                </Typography>
                <Box sx={{ display: "flex", gap: 1.5, justifyContent: "flex-end", mt: 2 }}>
                  <ModernButton
                    sx={(theme) => {
                      const p = (theme.vars || theme).palette;
                      return {
                        color: p.error.contrastText,
                        backgroundColor: p.error.main,
                        "&:hover": { backgroundColor: p.error.dark },
                        "&.Mui-disabled": {
                          opacity: 0.6,
                          backgroundColor: p.error.main,
                          color: p.error.contrastText,
                        },
                      };
                    }}
                    onClick={handleConfirmRoleChange}
                    loading={submitting}
                    disabled={countdown > 0}
                  >
                    {countdown > 0
                      ? t("account.roleSwitch.countdownBtn", { seconds: countdown })
                      : t("account.roleSwitch.confirmStudentFinal")}
                  </ModernButton>
                  <ModernButton
                    buttonVariant="secondary"
                    onClick={() => setStep(1)}
                    disabled={submitting}
                  >
                    {t("common.back")}
                  </ModernButton>
                </Box>
              </>
            )}
          </>
        )}
      </Box>
    </ModernDialog>
  );
}
