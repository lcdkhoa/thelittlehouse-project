"use client";

import { Box, CircularProgress, Link as MuiLink, Stack, TextField, Typography } from "@mui/material";
import Image from "next/image";
import { useState } from "react";
import { useBrand } from "@/brands/BrandContext";
import { ArrowIcon, ChevronIcon, KeyIcon, SproutIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * GuestGate (D-237) — the full-screen entry gate a share-link guest sees before
 * the player. It fully covers the lesson (an opaque brand scrim over the mascot
 * clip, no MUI Modal) so nothing behind is visible or interactive until the
 * guest picks a path — replacing the old in-`LessonPane` dialog that let the
 * lesson show through and re-triggered on every navigation (the "frozen next
 * lesson" bug). Lives once at the player level (`PlayerShell`).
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

  return (
    <Box
      sx={{
        position: "fixed",
        inset: 0,
        zIndex: 1400,
        display: "grid",
        placeItems: "center",
        p: 2,
        overflow: "hidden",
      }}
    >
      {/* Ambient mascot clip + brand scrim — decorative, sits behind the card. */}
      <Box
        component="video"
        src={clip}
        autoPlay
        muted
        loop
        playsInline
        aria-hidden
        sx={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
        }}
      />
      <Box
        aria-hidden
        sx={(theme) => {
          const p = (theme.vars || theme).palette;
          return {
            position: "absolute",
            inset: 0,
            background: `linear-gradient(160deg, rgba(${p.primary.mainChannel} / 0.92) 0%, rgba(${p.primary.darkChannel ?? p.primary.mainChannel} / 0.82) 100%)`,
            backdropFilter: "blur(2px)",
          };
        }}
      />

      {/* The decision card. */}
      <Box
        sx={{
          position: "relative",
          width: "100%",
          maxWidth: 460,
          borderRadius: "24px",
          bgcolor: "background.paper",
          boxShadow: "0 24px 70px rgba(0,0,0,0.35)",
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
              {brand.assets.logo ? (
                <Image src={brand.assets.logo} alt={brand.siteName} width={44} height={44} />
              ) : (
                <Typography
                  sx={{ fontFamily: "var(--font-display)", fontWeight: 800, color: "primary.main" }}
                >
                  {brand.siteName}
                </Typography>
              )}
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
                  sx={{ color: "text.disabled", textTransform: "uppercase", letterSpacing: ".1em" }}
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
