"use client";

// ─── "Học Vui Online" landing (D-154) ────────────────────────────────────────
// The white-label client's signed-out root page, built to their design: a
// sky-gradient hero with the mascot + greeting on the left and the sign-in
// card embedded on the right; a strip of four promises along the bottom.
// Shares the real auth logic via <LoginForm/> — presentation only here.

import {
  AutoStoriesOutlined,
  EmojiEventsOutlined,
  LockOutlined,
  SportsEsportsOutlined,
  VerifiedUserOutlined,
} from "@mui/icons-material";
import { Avatar, Box, Button, Divider, Paper, Stack, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useBrand } from "@/brands/BrandContext";
import LoginForm from "@/components/Auth/LoginForm";
import MascotVideo from "@/components/Landing/MascotVideo";
import UtilityControls from "@/components/Header/components/UtilityControls";
import { AUTH } from "@/configs/constants";
import { useTheme as useColorMode } from "@/contexts/ThemeContext";
import { useTranslation } from "@/contexts/LocaleContext";

const FEATURES = [
  { icon: AutoStoriesOutlined, title: "feature1Title", desc: "feature1Desc", color: "primary" },
  { icon: SportsEsportsOutlined, title: "feature2Title", desc: "feature2Desc", color: "success" },
  { icon: EmojiEventsOutlined, title: "feature3Title", desc: "feature3Desc", color: "secondary" },
  { icon: VerifiedUserOutlined, title: "feature4Title", desc: "feature4Desc", color: "warning" },
] as const;

export default function HocVuiLanding() {
  const { t } = useTranslation();
  const brand = useBrand();
  const theme = useTheme();
  const { theme: colorMode } = useColorMode();
  const dark = colorMode === "dark";
  // Prefer the mascot video; drop to the static image if it fails to load.
  const [clipFailed, setClipFailed] = useState(false);
  const showClip = Boolean(brand.assets.mascotClip) && !clipFailed;

  const heroBg = dark
    ? `linear-gradient(180deg, ${brand.ramps.neutral[950]} 0%, ${brand.ramps.primary[950]} 100%)`
    : `linear-gradient(180deg, ${brand.ramps.primary[100]} 0%, ${brand.ramps.neutral[50]} 78%, ${brand.ramps.success[50]} 100%)`;

  return (
    <Box
      sx={{
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        color: "text.primary",
        background: heroBg,
      }}
    >
      {/* ── Top bar: logo + tagline · language/theme controls ── */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          px: { xs: 2, md: 4 },
          py: 1.5,
          gap: 2,
        }}
      >
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          {brand.assets.logo ? (
            <Image src={brand.assets.logo} alt={brand.siteName} width={40} height={40} />
          ) : null}
          <Box>
            <Typography variant="h6" sx={{ color: "primary.main", lineHeight: 1.2 }}>
              {brand.siteName}
            </Typography>
            <Typography
              variant="caption"
              component="div"
              sx={{ color: "text.secondary", fontSize: "0.6875rem" }}
            >
              {t("landing.hocVui.tagline")}
            </Typography>
          </Box>
        </Stack>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <Typography
            variant="caption"
            sx={{
              display: { xs: "none", sm: "block" },
              color: "primary.main",
              bgcolor: alpha(theme.palette.primary.main, dark ? 0.16 : 0.08),
              px: 1.5,
              py: 0.75,
              borderRadius: 999,
            }}
          >
            {t("landing.hocVui.badges")}
          </Typography>
          <UtilityControls weather={false} notifications={false} account={false} />
        </Stack>
      </Box>

      {/* ── Hero: greeting + mascot | embedded sign-in card ── */}
      <Box
        sx={{
          flex: 1,
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "1.2fr 1fr" },
          alignItems: "center",
          gap: { xs: 4, md: 6 },
          px: { xs: 2, sm: 4, md: 8 },
          py: { xs: 4, md: 2 },
          maxWidth: 1280,
          mx: "auto",
          width: "100%",
        }}
      >
        <Stack spacing={3} sx={{ alignItems: { xs: "center", md: "flex-start" } }}>
          <Box sx={{ textAlign: { xs: "center", md: "left" } }}>
            <Typography variant="h1" sx={{ color: "primary.main", mb: 1 }}>
              {t("landing.hocVui.welcome")}
            </Typography>
            <Typography variant="subtitle1" sx={{ color: "text.secondary" }}>
              {t("landing.hocVui.slogan")}
            </Typography>
          </Box>
          {showClip || brand.assets.mascotImage ? (
            <Box
              sx={{
                position: "relative",
                width: { xs: 220, sm: 280, md: 340 },
                aspectRatio: "320 / 360",
              }}
            >
              {showClip ? (
                <MascotVideo
                  src={brand.assets.mascotClip as string}
                  fallbackSrc={null}
                  label={`${brand.siteName} mascot`}
                  onUnavailable={() => setClipFailed(true)}
                />
              ) : brand.assets.mascotImage ? (
                <Image
                  src={brand.assets.mascotImage}
                  alt=""
                  fill
                  priority
                  style={{ objectFit: "contain" }}
                />
              ) : null}
            </Box>
          ) : null}
        </Stack>

        <Paper
          elevation={6}
          sx={{
            p: { xs: 3, md: 4 },
            borderRadius: 5,
            width: "100%",
            maxWidth: 440,
            justifySelf: { xs: "center", md: "end" },
          }}
        >
          <Stack spacing={1} sx={{ alignItems: "center", mb: 2.5 }}>
            <Avatar
              sx={{ bgcolor: alpha(theme.palette.primary.main, 0.12), width: 52, height: 52 }}
            >
              <LockOutlined sx={{ color: "primary.main" }} />
            </Avatar>
            <Typography variant="h4">{t("landing.hocVui.signInTitle")}</Typography>
          </Stack>
          <LoginForm />
          <Divider sx={{ my: 2.5 }} />
          <Stack
            direction="row"
            spacing={1.5}
            sx={{ alignItems: "center", justifyContent: "center" }}
          >
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {t("landing.hocVui.noAccount")}
            </Typography>
            <Button component={Link} href={AUTH.routes.signUp} variant="outlined" size="small">
              {t("common.signUp")}
            </Button>
          </Stack>
        </Paper>
      </Box>

      {/* ── Feature strip ── */}
      <Box sx={{ bgcolor: "background.paper", borderTop: 1, borderColor: "divider" }}>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" },
            gap: { xs: 2, md: 3 },
            px: { xs: 2, sm: 4, md: 8 },
            py: 2.5,
            maxWidth: 1280,
            mx: "auto",
          }}
        >
          {FEATURES.map(({ icon: Icon, title, desc, color }) => (
            <Stack key={title} direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
              <Avatar
                sx={{
                  bgcolor: alpha(theme.palette[color].main, dark ? 0.2 : 0.12),
                  width: 44,
                  height: 44,
                }}
              >
                <Icon sx={{ color: `${color}.main`, fontSize: 24 }} />
              </Avatar>
              <Box>
                <Typography variant="caption" component="div" sx={{ fontWeight: 700 }}>
                  {t(`landing.hocVui.${title}`)}
                </Typography>
                <Typography variant="caption" component="div" sx={{ color: "text.secondary" }}>
                  {t(`landing.hocVui.${desc}`)}
                </Typography>
              </Box>
            </Stack>
          ))}
        </Box>
      </Box>
    </Box>
  );
}
