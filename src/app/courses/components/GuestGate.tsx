"use client";

import {
  Box,
  CircularProgress,
  Link as MuiLink,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useBrand } from "@/brands/BrandContext";
import UtilityControls from "@/components/Header/components/UtilityControls";
import { ArrowIcon, ChevronIcon, KeyIcon, SproutIcon } from "@/components/icons";
import MascotFigure from "@/components/Landing/MascotFigure";
import WeatherScene from "@/components/Landing/WeatherScene";
import ModernButton from "@/components/ModernButton";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * GuestGate (D-237) — the full-screen entry gate a share-link guest sees before
 * the player. It fully covers the lesson (no MUI Modal) so nothing behind is
 * visible or interactive until the guest picks a path — replacing the old
 * in-`LessonPane` dialog that let the lesson show through and re-triggered on
 * every navigation (the "frozen next lesson" bug). Lives once at the player
 * level (`PlayerShell`).
 *
 * It shares the signed-out landing's look — a light `WeatherScene` background,
 * the landing top bar (brand logo + language switch), and the same full-figure
 * `MascotFigure` beside the decision card — rather than the old opaque
 * brand-green scrim that drowned the mascot.
 */
export default function GuestGate({
  hydrated,
  courseTitle,
  loginHref,
  onEnter,
}: {
  /** localStorage read yet? While false we show a spinner, never a stale gate. */
  hydrated: boolean;
  courseTitle: string;
  loginHref: string;
  /** Called with the guest's chosen name — the caller persists it and unmounts us. */
  onEnter: (name: string) => void;
}) {
  const { t } = useTranslation();
  const brand = useBrand();
  const [step, setStep] = useState<"choice" | "name">("choice");
  const [name, setName] = useState("");
  const clip = brand.assets.mascotClip ?? "/clips/hi.webm";
  const logoSrc = brand.assets.logo ?? brand.assets.favicon;

  // Time-of-day for the shared WeatherScene tint — resolved on the client only
  // (default day) so the gate can never trip an SSR hydration mismatch.
  const [isDay, setIsDay] = useState(true);
  useEffect(() => {
    const hour = new Date().getHours();
    setIsDay(hour >= 5 && hour < 18);
  }, []);

  return (
    <Box
      sx={{
        position: "fixed",
        inset: 0,
        zIndex: 1400,
        overflow: "hidden",
        bgcolor: "background.default",
      }}
    >
      {/* Light, time-reactive background shared with the landing hero. */}
      <WeatherScene isDay={isDay} />

      <Box
        sx={{
          position: "relative",
          zIndex: 3,
          height: "100%",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Top bar — same chrome as the signed-out landing (logo + language). */}
        <Box
          component="header"
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            px: { xs: 2.5, sm: 5 },
            py: 2.5,
            flexShrink: 0,
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
            <Image
              src={logoSrc}
              alt={brand.siteName}
              width={60}
              height={60}
              style={{ objectFit: "contain" }}
            />
            <Typography
              sx={{
                fontFamily: "var(--font-display)",
                fontWeight: 800,
                fontSize: "1.1rem",
                letterSpacing: "-0.02em",
              }}
            >
              {brand.siteName}
            </Typography>
          </Box>

          <UtilityControls
            weather={false}
            notifications={false}
            account={false}
            frosted
            sx={{ gap: 1.25 }}
          />
        </Box>

        {/* Foreground: decision card beside the full-figure mascot (stacked on
            mobile, card first). */}
        <Box
          sx={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            px: { xs: 2.5, md: 6 },
            py: { xs: 3, md: 4 },
          }}
        >
          <Box
            sx={{
              width: "100%",
              maxWidth: 1040,
              display: "flex",
              flexDirection: { xs: "column-reverse", md: "row" },
              alignItems: "center",
              justifyContent: "center",
              gap: { xs: 2.5, md: 8 },
            }}
          >
            {/* The decision card. */}
            <Box
              sx={{
                position: "relative",
                width: "100%",
                maxWidth: 460,
                flexShrink: 0,
                borderRadius: "24px",
                bgcolor: "background.paper",
                border: "1px solid",
                borderColor: "divider",
                boxShadow: "0 20px 60px rgba(0,0,0,0.12)",
                p: { xs: 3, sm: 4 },
              }}
            >
              {!hydrated ? (
                <Stack sx={{ alignItems: "center", py: 5, gap: 2 }}>
                  <CircularProgress size={28} />
                </Stack>
              ) : step === "choice" ? (
                <Stack spacing={2.5}>
                  <Stack spacing={1} sx={{ alignItems: "center", textAlign: "center" }}>
                    {courseTitle ? (
                      <Typography
                        variant="caption"
                        sx={{
                          fontWeight: 800,
                          letterSpacing: "0.08em",
                          textTransform: "uppercase",
                          color: "primary.main",
                        }}
                      >
                        {courseTitle}
                      </Typography>
                    ) : null}
                    <Typography variant="h4" sx={{ fontWeight: 800 }}>
                      {t("guest.entry.heading")}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {t("guest.entry.invited")}
                    </Typography>
                  </Stack>

                  <Stack spacing={1.5}>
                    <ChoiceRow
                      component={MuiLink}
                      href={loginHref}
                      icon={<KeyIcon size={20} />}
                      title={t("guest.entry.haveAccount")}
                      hint={t("guest.entry.haveAccountHint")}
                      primary
                    />
                    <Stack direction="row" sx={{ alignItems: "center", gap: 1.5 }}>
                      <Box sx={{ flex: 1, height: "1px", bgcolor: "divider" }} />
                      <Typography
                        variant="caption"
                        sx={{
                          color: "text.disabled",
                          textTransform: "uppercase",
                          letterSpacing: ".1em",
                        }}
                      >
                        {t("guest.entry.or")}
                      </Typography>
                      <Box sx={{ flex: 1, height: "1px", bgcolor: "divider" }} />
                    </Stack>
                    <ChoiceRow
                      onClick={() => setStep("name")}
                      icon={<SproutIcon size={20} />}
                      title={t("guest.entry.asGuest")}
                      hint={t("guest.entry.asGuestHint")}
                    />
                  </Stack>
                </Stack>
              ) : (
                <Stack spacing={2.5}>
                  <Stack spacing={0.5} sx={{ textAlign: "center" }}>
                    <Typography variant="h4" sx={{ fontWeight: 800 }}>
                      {t("guest.entry.nameHeading")}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {t("guest.entry.nameHint")}
                    </Typography>
                  </Stack>
                  <TextField
                    label={t("guest.entry.nameLabel")}
                    placeholder={t("guest.entry.namePlaceholder")}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && name.trim()) onEnter(name.trim());
                    }}
                    autoFocus
                    fullWidth
                  />
                  <Stack spacing={1}>
                    <ModernButton
                      buttonVariant="primary"
                      disabled={!name.trim()}
                      onClick={() => onEnter(name.trim())}
                      withArrow
                    >
                      {t("guest.entry.start")}
                    </ModernButton>
                    <ModernButton
                      buttonVariant="ghost"
                      size="small"
                      startIcon={<ArrowIcon size={16} sx={{ transform: "rotate(180deg)" }} />}
                      onClick={() => setStep("choice")}
                    >
                      {t("guest.entry.back")}
                    </ModernButton>
                  </Stack>
                </Stack>
              )}
            </Box>

            {/* Full-figure mascot — the same character as the landing hero. Hidden
              on the smallest screens so the decision card always fits. */}
            <MascotFigure
              src={clip}
              label={`${brand.siteName} mascot`}
              sx={{
                display: { xs: "none", sm: "flex" },
                width: { xs: "min(70vw, 300px)", md: "clamp(300px, 30vw, 440px)" },
                height: { xs: "min(42vh, 340px)", md: "min(72vh, 560px)" },
              }}
            />
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

/** A tappable option row: tinted icon tile + title/hint + chevron. Renders as a
 *  link (login) or a button (guest) via `component`/`onClick`. */
function ChoiceRow({
  icon,
  title,
  hint,
  primary = false,
  component,
  href,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  hint: string;
  primary?: boolean;
  component?: React.ElementType;
  href?: string;
  onClick?: () => void;
}) {
  return (
    <Box
      component={component ?? "button"}
      href={href}
      type={component ? undefined : "button"}
      onClick={onClick}
      onKeyDown={
        component
          ? undefined
          : (e: React.KeyboardEvent) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick?.();
              }
            }
      }
      sx={(theme) => {
        const p = (theme.vars || theme).palette;
        return {
          display: "flex",
          alignItems: "center",
          gap: 1.5,
          width: "100%",
          textAlign: "left",
          textDecoration: "none",
          cursor: "pointer",
          border: "1px solid",
          borderColor: primary ? "primary.main" : "divider",
          bgcolor: primary ? `rgba(${p.primary.mainChannel} / 0.06)` : "background.paper",
          color: "text.primary",
          borderRadius: "16px",
          p: 1.75,
          transition: "border-color .15s, box-shadow .15s, transform .15s",
          "&:hover": {
            borderColor: "primary.main",
            boxShadow: `0 6px 18px rgba(${p.primary.mainChannel} / 0.14)`,
            transform: "translateY(-1px)",
          },
        };
      }}
    >
      <Box
        sx={(theme) => {
          const p = (theme.vars || theme).palette;
          return {
            width: 42,
            height: 42,
            flexShrink: 0,
            borderRadius: "12px",
            display: "grid",
            placeItems: "center",
            color: "primary.main",
            bgcolor: `rgba(${p.primary.mainChannel} / 0.12)`,
          };
        }}
      >
        {icon}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontWeight: 700 }}>{title}</Typography>
        <Typography variant="caption" color="text.secondary">
          {hint}
        </Typography>
      </Box>
      <ChevronIcon size={18} sx={{ color: "text.disabled", transform: "rotate(-90deg)" }} />
    </Box>
  );
}
