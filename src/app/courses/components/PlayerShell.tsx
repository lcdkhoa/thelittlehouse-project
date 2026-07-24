"use client";

import { Box, Drawer, IconButton, Tooltip, Typography } from "@mui/material";
import type { Theme } from "@mui/material/styles";
import type { ReactNode } from "react";
import { Fragment, useState, useEffect } from "react";
import HeaderClockWidget from "@/components/Header/components/HeaderClockWidget";
import { ClockIcon, GearIcon, MaximizeIcon, MenuIcon, MinimizeIcon } from "@/components/icons";
import ModernShareButton from "@/components/ModernShareButton";
import { courseAccentCssVars, isCourseAccentKey } from "@/configs/course-accents";
import { CourseSettingsProvider, useCourseSettings } from "@/contexts/CourseSettingsContext";
import { useDevice } from "@/contexts/DeviceContext";
import {
  GuestSessionProvider,
  useGuestSessionContext,
} from "@/contexts/GuestSessionContext";
import { QuizTimerProvider, useQuizTimer, useQuizTimerSeconds } from "@/contexts/QuizTimerContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { type CourseSettings, PLAYER_GUTTER } from "@/lib/course-settings";
import CourseSettingsDialog from "./CourseSettingsDialog";
import GuestGate from "./GuestGate";

/**
 * Course player chrome. Replaces the global header while in a course: a slim top
 * bar with the clock/weather widget, the centered progress pill, and a settings
 * gear. Applies the per-course theme override and focus mode. The progress/rail/
 * pane are passed in as slots (rendered by the server page) so they sit inside
 * the settings context + theme provider.
 */
export default function PlayerShell({
  courseId,
  accentKey = null,
  shareTitle,
  sharePrivate = false,
  initialSettings,
  resetDefaults,
  canCustomizeBg = false,
  isGuest = false,
  progress,
  rail,
  pane,
}: {
  courseId: string;
  /** Teacher-chosen course accent (whitelist key); null = brand default. */
  accentKey?: string | null;
  /** Share-sheet title (course title). Omit to hide the share button. */
  shareTitle?: string;
  /** Course is not PUBLIC — remind the sharer that recipients need access. */
  sharePrivate?: boolean;
  initialSettings: CourseSettings;
  resetDefaults: CourseSettings;
  /** Course-level unlock for the content-background settings (owner-tier gate, D-152). */
  canCustomizeBg?: boolean;
  /** Anonymous share-link guest (D-233/237) — hosts the entry gate + guest progress. */
  isGuest?: boolean;
  progress: ReactNode;
  rail: ReactNode;
  pane: ReactNode;
}) {
  return (
    // Guest session sits OUTSIDE the settings/timer tree so the entry gate +
    // localStorage progress live once for the whole player and survive lesson
    // navigation (D-237 — the pane remounts per ?lesson=, this must not).
    <GuestSessionProvider courseId={courseId} isGuest={isGuest}>
      <CourseSettingsProvider
        courseId={courseId}
        initial={initialSettings}
        resetDefaults={resetDefaults}
      >
        <QuizTimerProvider>
          <Chrome
            accentKey={accentKey}
            shareTitle={shareTitle}
            sharePrivate={sharePrivate}
            canCustomizeBg={canCustomizeBg}
            progress={progress}
            rail={rail}
            pane={pane}
          />
        </QuizTimerProvider>
      </CourseSettingsProvider>
      {isGuest ? <GuestGateHost courseTitle={shareTitle ?? ""} /> : null}
    </GuestSessionProvider>
  );
}

/**
 * Renders the full-screen entry gate until the guest picks a path (D-237).
 * Reads the player-level guest session so the gate mounts once — not per lesson,
 * which is what made the old in-`LessonPane` dialog re-fire and freeze the page.
 */
function GuestGateHost({ courseTitle }: { courseTitle: string }) {
  const guest = useGuestSessionContext();
  // Hydrated with a name → the guest is already in; render nothing.
  if (!guest || guest.name) return null;
  const loginHref =
    typeof window !== "undefined"
      ? `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`
      : "/login";
  return (
    <GuestGate
      hydrated={guest.hydrated}
      courseTitle={courseTitle}
      loginHref={loginHref}
      onEnter={(name) => guest.setName(name)}
    />
  );
}

function Chrome({
  accentKey,
  shareTitle,
  sharePrivate,
  canCustomizeBg,
  progress,
  rail,
  pane,
}: {
  accentKey: string | null;
  shareTitle?: string;
  sharePrivate?: boolean;
  canCustomizeBg: boolean;
  progress: ReactNode;
  rail: ReactNode;
  pane: ReactNode;
}) {
  const { settings, update } = useCourseSettings();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  // Below `md` the rail can't sit beside the lesson (it would push content off
  // screen), so it collapses into a slide-out drawer toggled from the top bar.
  const { isMobile } = useDevice();
  const [railOpen, setRailOpen] = useState(false);
  const { isActive, isStarted, durationMinutes } = useQuizTimer();
  const remainingSeconds = useQuizTimerSeconds();
  const [notification, setNotification] = useState<string | null>(null);
  // The rail (mobile drawer) is hidden in focus mode just like on desktop.
  const showRail = !settings.focusMode;

  // Focus mode: hide ALL chrome (top bar + rail); Esc exits. The quiz timer
  // stays visible in the floating cluster so a countdown is never hidden.
  useEffect(() => {
    if (!settings.focusMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") update({ focusMode: false });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [settings.focusMode, update]);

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

  // The quiz countdown chip is showing — on mobile it stands in for the wall
  // clock, so we hide the clock chip to leave the slim bar room for both.
  const timerActive = isActive && isStarted && remainingSeconds > 0;

  const getTimerColors = (theme: Theme) => {
    const p = (theme.vars || theme).palette;
    const key = isRed ? ("error" as const) : isYellow ? ("warning" as const) : ("success" as const);
    return {
      color: p[key].main,
      bgcolor: `rgba(${p[key].mainChannel} / 0.08)`,
      borderColor: p[key].light,
    };
  };

  // Teacher-chosen course accent (customize_appearance): a scoped CSS-variable
  // override that re-points the primary slot + --lh action roles for this
  // subtree. Whitelist-only — see src/configs/course-accents.ts.
  const accentVars = isCourseAccentKey(accentKey)
    ? (courseAccentCssVars(accentKey) as React.CSSProperties)
    : undefined;

  // A teacher's custom content background (D-152) now grounds the WHOLE player
  // body — behind the rail, the lesson card AND the notes rail (D-243) — not
  // just the content pane. The three cards stay paper and float on top. Empty
  // when unset, so the neutral `background.body` ground shows through.
  const groundSx =
    settings.bgType === "color" && settings.bgColor
      ? { bgcolor: settings.bgColor }
      : settings.bgType === "image" && settings.bgImage
        ? {
            backgroundImage: `url(${settings.bgImage})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            backgroundAttachment: "fixed",
          }
        : {};

  // Quiz countdown chip (+ milestone toast). Rendered in the top bar, and in
  // the floating cluster while focus mode hides the bar — a running countdown
  // must never disappear.
  const timerChip = timerActive ? (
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
        <ClockIcon size={18} />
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
            bgcolor: (theme) => {
              /* v8 ignore next -- theme.vars is always set (cssVariables theme, D-157) */
              const p = (theme.vars || theme).palette;
              return `rgba(${p.background.paperChannel} / 0.95)`;
            },
            backdropFilter: "blur(8px)",
            color: "text.primary",
            boxShadow: "0 4px 20px rgba(0,0,0,0.08), 0 2px 6px rgba(0,0,0,0.04)",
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
  ) : null;

  return (
    <Fragment>
      <Box
        style={accentVars}
        sx={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
          bgcolor: "background.default",
        }}
      >
        {/* Top bar: clock/weather · progress (centered) · settings. Hidden
            entirely in focus mode (a floating exit cluster replaces it).
            On mobile only the progress pill flexes — the menu/clock/timer/settings
            stay at their content width so the pill can't overlap them. */}
        {!settings.focusMode ? (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: { xs: 1, md: 1.5 },
              px: { xs: 1.5, md: 3 },
              py: 0.75,
              borderBottom: "1px solid",
              borderColor: "divider",
              bgcolor: "background.paper",
              flexShrink: 0,
            }}
          >
            <Box
              sx={{
                flex: { xs: "0 0 auto", md: 1 },
                display: "flex",
                minWidth: 0,
                alignItems: "center",
                gap: 1,
              }}
            >
              {isMobile && showRail ? (
                <Tooltip title={t("courses.player.lessonsMenu")}>
                  <IconButton
                    onClick={() => setRailOpen(true)}
                    size="small"
                    edge="start"
                    aria-label={t("courses.player.lessonsMenu")}
                  >
                    <MenuIcon size={20} />
                  </IconButton>
                </Tooltip>
              ) : null}
              {/* Mobile keeps a compact clock-only chip; desktop shows the full
                weather/clock widget. While the quiz countdown is up, the mobile
                clock is hidden (the countdown replaces it). */}
              {!settings.hideWidgets && !(isMobile && timerActive) ? <HeaderClockWidget /> : null}
            </Box>
            <Box
              sx={{
                flex: { xs: 1, md: "0 1 560px" },
                display: "flex",
                justifyContent: "center",
                minWidth: 0,
              }}
            >
              {progress}
            </Box>
            <Box
              sx={{
                flex: { xs: "0 0 auto", md: 1 },
                display: "flex",
                justifyContent: "flex-end",
                alignItems: "center",
                gap: { xs: 1, md: 1.5 },
              }}
            >
              {timerChip}
              {shareTitle ? (
                <ModernShareButton title={shareTitle} privateNotice={sharePrivate} />
              ) : null}
              <Tooltip title={t("courses.player.focusMode")}>
                <IconButton
                  onClick={() => update({ focusMode: true })}
                  size="small"
                  aria-label={t("courses.player.focusMode")}
                >
                  <MaximizeIcon size={20} />
                </IconButton>
              </Tooltip>
              <Tooltip title={t("courses.settings.title")}>
                <IconButton onClick={() => setOpen(true)} size="small">
                  <GearIcon size={20} />
                </IconButton>
              </Tooltip>
            </Box>
          </Box>
        ) : (
          /* Focus mode: frosted floating cluster — quiz timer (if running) +
             exit button. Esc also exits (see the keydown effect above). */
          <Box
            sx={{
              position: "fixed",
              top: 12,
              right: 16,
              zIndex: 1200,
              display: "flex",
              alignItems: "center",
              gap: 1,
            }}
          >
            {timerChip}
            <Tooltip title={t("courses.player.exitFocus")}>
              <IconButton
                onClick={() => update({ focusMode: false })}
                size="small"
                aria-label={t("courses.player.exitFocus")}
                sx={(theme) => {
                  /* v8 ignore next -- theme.vars is always set (cssVariables theme, D-157) */
                  const p = (theme.vars || theme).palette;
                  return {
                    bgcolor: `rgba(${p.background.paperChannel} / 0.7)`,
                    border: "1px solid",
                    borderColor: "divider",
                    backdropFilter: "blur(10px)",
                    "&:hover": { bgcolor: "background.paper" },
                  };
                }}
              >
                <MinimizeIcon size={20} />
              </IconButton>
            </Tooltip>
          </Box>
        )}

        {/* Content: rail (desktop, unless focus mode) + lesson pane. On mobile the
            rail moves into the drawer below, so the pane gets the full width.
            This row is the "ground" the rail + lesson + notes cards float on
            (Coursera-style); padding insets the cards and the gap separates them.
            A teacher's custom background (D-243) paints this whole ground. */}
        <Box
          data-testid="player-ground"
          sx={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: "row",
            bgcolor: "background.body",
            ...groundSx,
            gap: { xs: 0, md: PLAYER_GUTTER },
            p: { xs: 1, md: PLAYER_GUTTER },
          }}
        >
          {/* Keyed so React doesn't treat these prop-passed nodes as an unkeyed
              list; Fragment is layout-transparent so flex sizing is unaffected. */}
          {showRail && !isMobile ? <Fragment key="rail">{rail}</Fragment> : null}
          <Fragment key="pane">{pane}</Fragment>
        </Box>
      </Box>

      {/* Mobile: the module tree as a slide-out drawer. Tapping a lesson link
          inside it navigates (soft nav) and closes the drawer via delegation. */}
      {showRail ? (
        <Drawer
          open={isMobile && railOpen}
          onClose={() => setRailOpen(false)}
          // Portals render outside the scoped wrapper — re-apply the accent
          // vars on the drawer paper so it matches the player.
          slotProps={{
            paper: {
              sx: { width: 320, maxWidth: "86vw" },
              style: accentVars,
            },
          }}
        >
          <Box
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("a")) setRailOpen(false);
            }}
            sx={{
              height: "100%",
              display: "flex",
              flexDirection: "column",
              // Make the rail (the <nav> root) the scroll container so a long
              // module list scrolls inside the drawer instead of overflowing it.
              "& > nav": { flex: 1, minHeight: 0 },
            }}
          >
            {rail}
          </Box>
        </Drawer>
      ) : null}

      <CourseSettingsDialog
        open={open}
        onClose={() => setOpen(false)}
        canCustomizeBg={canCustomizeBg}
      />
    </Fragment>
  );
}
