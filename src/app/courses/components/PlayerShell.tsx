"use client";

import { SettingsOutlined, TimerOutlined } from "@mui/icons-material";
import { alpha, Box, IconButton, Tooltip, Typography } from "@mui/material";
import { ThemeProvider as MUIThemeProvider, type Theme } from "@mui/material/styles";
import type { ReactNode } from "react";
import { Fragment, useState, useEffect } from "react";
import HeaderWeatherWidget from "@/components/Header/components/HeaderWeatherWidget";
import { CourseSettingsProvider, useCourseSettings } from "@/contexts/CourseSettingsContext";
import { QuizTimerProvider, useQuizTimer } from "@/contexts/QuizTimerContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useTranslation } from "@/contexts/LocaleContext";
import type { CourseSettings } from "@/lib/course-settings";
import { darkTheme, lightTheme } from "@/styles/theme";
import CourseSettingsDialog from "./CourseSettingsDialog";

/**
 * Course player chrome. Replaces the global header while in a course: a slim top
 * bar with the clock/weather widget, the centered progress pill, and a settings
 * gear. Applies the per-course theme override and focus mode. The progress/rail/
 * pane are passed in as slots (rendered by the server page) so they sit inside
 * the settings context + theme provider.
 */
export default function PlayerShell({
  courseId,
  initialSettings,
  resetDefaults,
  progress,
  rail,
  pane,
}: {
  courseId: string;
  initialSettings: CourseSettings;
  resetDefaults: CourseSettings;
  progress: ReactNode;
  rail: ReactNode;
  pane: ReactNode;
}) {
  return (
    <CourseSettingsProvider
      courseId={courseId}
      initial={initialSettings}
      resetDefaults={resetDefaults}
    >
      <QuizTimerProvider>
        <Chrome progress={progress} rail={rail} pane={pane} />
      </QuizTimerProvider>
    </CourseSettingsProvider>
  );
}

function Chrome({
  progress,
  rail,
  pane,
}: {
  progress: ReactNode;
  rail: ReactNode;
  pane: ReactNode;
}) {
  const { settings } = useCourseSettings();
  const { theme: globalTheme } = useTheme();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { isActive, isStarted, remainingSeconds, durationMinutes } = useQuizTimer();
  const [notification, setNotification] = useState<string | null>(null);

  // Monitor remaining seconds to trigger milestone notifications (1/4, 2/4, 3/4)
  useEffect(() => {
    if (!isActive || !isStarted || !durationMinutes || remainingSeconds <= 0) {
      setNotification(null);
      return;
    }

    const totalSeconds = durationMinutes * 60;
    const m1 = totalSeconds - Math.round(totalSeconds * 0.25);
    const m2 = totalSeconds - Math.round(totalSeconds * 0.5);
    const m3 = totalSeconds - Math.round(totalSeconds * 0.75);

    let milestoneKey: string | null = null;
    if (remainingSeconds === m1) {
      milestoneKey = "1/4";
    } else if (remainingSeconds === m2) {
      milestoneKey = "2/4";
    } else if (remainingSeconds === m3) {
      milestoneKey = "3/4";
    }

    if (milestoneKey) {
      setNotification(milestoneKey);
      const timer = setTimeout(() => {
        setNotification(null);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [remainingSeconds, durationMinutes, isActive, isStarted]);

  // Dynamic clock chip color calculation based on milestones
  const totalSeconds = durationMinutes ? durationMinutes * 60 : 0;
  const isRed = totalSeconds > 0 && remainingSeconds < totalSeconds * 0.25;
  const isYellow =
    totalSeconds > 0 &&
    remainingSeconds >= totalSeconds * 0.25 &&
    remainingSeconds < totalSeconds * 0.5;

  const getTimerColors = (theme: Theme) => {
    if (isRed) {
      return {
        color: theme.palette.error.main,
        bgcolor: alpha(theme.palette.error.main, 0.08),
        borderColor: theme.palette.error.light,
      };
    }
    if (isYellow) {
      return {
        color: theme.palette.warning.main,
        bgcolor: alpha(theme.palette.warning.main, 0.08),
        borderColor: theme.palette.warning.light,
      };
    }
    return {
      color: theme.palette.success.main,
      bgcolor: alpha(theme.palette.success.main, 0.08),
      borderColor: theme.palette.success.light,
    };
  };

  // Per-course theme override; null = follow the global theme.
  const effective = settings.theme ?? globalTheme;

  return (
    <MUIThemeProvider theme={effective === "dark" ? darkTheme : lightTheme}>
      <Box
        sx={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
          bgcolor: "background.default",
        }}
      >
        {/* Top bar: clock/weather · progress (centered) · settings */}
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1.5,
            px: { xs: 2, md: 3 },
            py: 0.75,
            borderBottom: "1px solid",
            borderColor: "divider",
            bgcolor: "background.paper",
            flexShrink: 0,
          }}
        >
          <Box sx={{ flex: 1, display: "flex", minWidth: 0, alignItems: "center" }}>
            {!settings.hideWidgets ? <HeaderWeatherWidget /> : null}
          </Box>
          <Box sx={{ flex: "0 1 560px", display: "flex", justifyContent: "center", minWidth: 0 }}>
            {progress}
          </Box>
          <Box
            sx={{
              flex: 1,
              display: "flex",
              justifyContent: "flex-end",
              alignItems: "center",
              gap: 1.5,
            }}
          >
            {isActive && isStarted && remainingSeconds > 0 && (
              <Box sx={{ position: "relative", display: "inline-flex" }}>
                <Box
                  sx={(theme) => {
                    const colors = getTimerColors(theme);
                    return {
                      display: "flex",
                      alignItems: "center",
                      gap: 1,
                      color: colors.color,
                      bgcolor: colors.bgcolor,
                      border: "1px solid",
                      borderColor: colors.borderColor,
                      borderRadius: "20px",
                      px: 1.5,
                      py: 0.5,
                      animation: isRed ? "pulse 1s infinite alternate" : "none",
                      "@keyframes pulse": {
                        "0%": { opacity: 0.6 },
                        "100%": { opacity: 1 },
                      },
                    };
                  }}
                >
                  <TimerOutlined sx={{ fontSize: 18 }} />
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>
                    {(() => {
                      const m = Math.floor(remainingSeconds / 60);
                      const s = remainingSeconds % 60;
                      return `${m}:${s < 10 ? "0" : ""}${s}`;
                    })()}
                  </Typography>
                </Box>

                {/* Micro-Notification Tooltip */}
                {notification && (
                  <Box
                    sx={{
                      position: "absolute",
                      top: "calc(100% + 8px)",
                      right: 0,
                      zIndex: 100,
                      minWidth: "max-content",
                      bgcolor: (theme) =>
                        effective === "dark"
                          ? alpha(theme.palette.background.paper, 0.9)
                          : alpha(theme.palette.background.paper, 0.95),
                      backdropFilter: "blur(8px)",
                      color: "text.primary",
                      boxShadow: (theme) =>
                        `0 4px 20px ${alpha(theme.palette.common.black, 0.08)}, 0 2px 6px ${alpha(theme.palette.common.black, 0.04)}`,
                      border: "1px solid",
                      borderColor: "divider",
                      borderRadius: "10px",
                      px: 2,
                      py: 1,
                      transformOrigin: "top right",
                      animation: "slideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1)",
                      "@keyframes slideIn": {
                        "0%": { opacity: 0, transform: "translateY(-8px) scale(0.95)" },
                        "100%": { opacity: 1, transform: "translateY(0) scale(1)" },
                      },
                    }}
                  >
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {t(`courses.quiz.milestoneElapsed`, { fraction: notification })}
                    </Typography>
                  </Box>
                )}
              </Box>
            )}
            <Tooltip title={t("courses.settings.title")}>
              <IconButton onClick={() => setOpen(true)} size="small">
                <SettingsOutlined />
              </IconButton>
            </Tooltip>
          </Box>
        </Box>

        {/* Content: rail (unless focus mode) + lesson pane */}
        <Box
          sx={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: { xs: "column", md: "row" },
          }}
        >
          {/* Keyed so React doesn't treat these prop-passed nodes as an unkeyed
              list; Fragment is layout-transparent so flex sizing is unaffected. */}
          {!settings.focusMode ? <Fragment key="rail">{rail}</Fragment> : null}
          <Fragment key="pane">{pane}</Fragment>
        </Box>
      </Box>

      <CourseSettingsDialog open={open} onClose={() => setOpen(false)} />
    </MUIThemeProvider>
  );
}
