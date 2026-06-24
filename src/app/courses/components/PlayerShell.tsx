"use client";

import { SettingsOutlined } from "@mui/icons-material";
import { Box, IconButton, Tooltip } from "@mui/material";
import { ThemeProvider as MUIThemeProvider } from "@mui/material/styles";
import type { ReactNode } from "react";
import { Fragment, useState } from "react";
import HeaderWeatherWidget from "@/components/Header/components/HeaderWeatherWidget";
import { CourseSettingsProvider, useCourseSettings } from "@/contexts/CourseSettingsContext";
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
    <CourseSettingsProvider courseId={courseId} initial={initialSettings} resetDefaults={resetDefaults}>
      <Chrome progress={progress} rail={rail} pane={pane} />
    </CourseSettingsProvider>
  );
}

function Chrome({ progress, rail, pane }: { progress: ReactNode; rail: ReactNode; pane: ReactNode }) {
  const { settings } = useCourseSettings();
  const { theme: globalTheme } = useTheme();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  // Per-course theme override; null = follow the global theme.
  const effective = settings.theme ?? globalTheme;

  return (
    <MUIThemeProvider theme={effective === "dark" ? darkTheme : lightTheme}>
      <Box
        sx={{ height: "100%", display: "flex", flexDirection: "column", bgcolor: "background.default" }}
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
          <Box sx={{ flex: 1, display: "flex", justifyContent: "flex-end" }}>
            <Tooltip title={t("courses.settings.title")}>
              <IconButton onClick={() => setOpen(true)} size="small">
                <SettingsOutlined />
              </IconButton>
            </Tooltip>
          </Box>
        </Box>

        {/* Content: rail (unless focus mode) + lesson pane */}
        <Box
          sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: { xs: "column", md: "row" } }}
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
