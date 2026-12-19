"use client";

import {
  BellIcon,
  BookOpenIcon,
  ChevronIcon,
  GearIcon,
  GraduationCapIcon,
  HelpIcon,
  LogInIcon,
  PaletteIcon,
  SparkleIcon,
  UserCircleIcon,
} from "@/components/icons";
import {
  Avatar,
  Badge,
  Box,
  Button,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
} from "@mui/material";
import { useTheme as useMuiTheme } from "@mui/material/styles";
import { useRouter } from "nextjs-toploader/app";
import { useRef, useState } from "react";
import { useBrand } from "@/brands/BrandContext";
import ModernCopyButton from "@/components/ModernCopyButton";
import ModernDialog from "@/components/ModernDialog";
import { AUTH, HOME } from "@/configs/constants";
import { useAuth } from "@/contexts/AuthContext";
import { useEntitlements } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { CHROME } from "@/styles/chrome";
import { THEME_IDS, THEMES, resolveSkinId } from "@/themes/registry";
import { useThemePreference } from "@/themes/ThemePreferenceContext";

// Tier accent for the header avatar: pine ring for premium, straw-gold ring for
// ultra (free → no ring) — same tier colors as ModernPlanIcon on /pricing (premium =
// primary, ultra = warning/straw, the paid-tier identity color).

import RoleSwitchModal from "@/components/Auth/RoleSwitchModal";

/**
 * Header auth control: a sign-in button when anonymous, an account menu when
 * signed in. Renders nothing while the session is resolving to avoid a flash.
 */
export default function HeaderAuth() {
  const router = useRouter();
  const { t } = useTranslation();
  const { user, isLoading, isAuthenticated, signOut } = useAuth();
  const { planKey } = useEntitlements();
  const { themePreset } = useThemePreference();
  const brand = useBrand();
  const muiTheme = useMuiTheme();
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const [easterEggOpen, setEasterEggOpen] = useState(false);
  const [roleSwitchOpen, setRoleSwitchOpen] = useState(false);
  const clickCountRef = useRef(0);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleVersionClick = () => {
    clickCountRef.current += 1;
    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
    }
    if (clickCountRef.current >= 7) {
      clickCountRef.current = 0;
      setAnchor(null);
      setEasterEggOpen(true);
    } else {
      clickTimerRef.current = setTimeout(() => {
        clickCountRef.current = 0;
      }, 2000);
    }
  };

  if (isLoading) return null;

  if (!isAuthenticated || !user) {
    return (
      <Button
        component="a"
        href={AUTH.routes.signIn}
        variant="outlined"
        startIcon={<LogInIcon size={16} />}
        sx={{
          borderColor: "divider",
          color: "text.primary",
          height: CHROME.controlHeight,
          px: 1.5,
          borderRadius: `${CHROME.controlRadius}px`,
          fontSize: "var(--lh-text-md)",
          fontWeight: 600,
          "& .MuiButton-startIcon": { mr: "6px" },
        }}
      >
        {t("common.signIn")}
      </Button>
    );
  }

  const initial = (user.name || user.email).trim().charAt(0).toUpperCase();
  const paletteVars = (muiTheme.vars || muiTheme).palette;
  // Tier badge is teacher-only SaaS visual — students don't buy plans, so they
  // see no badge/ring even if the underlying tier is still active in DB.
  const isTeacherOrAdmin = user.role === "teacher" || user.role === "admin";
  const tier =
    isTeacherOrAdmin && planKey === "premium"
      ? paletteVars.primary
      : isTeacherOrAdmin && planKey === "ultra"
        ? paletteVars.warning
        : null;
  const ring = tier ? { border: tier.main, glow: `rgba(${tier.mainChannel} / 0.55)` } : undefined;
  const planText =
    isTeacherOrAdmin && planKey === "premium"
      ? "PREM"
      : isTeacherOrAdmin && planKey === "ultra"
        ? "ULTRA"
        : null;
  const badgeColor = tier?.main ?? paletteVars.warning.main;

  // Ô màu nào được viền: skin ĐANG CÓ HIỆU LỰC, không phải `themePreset` thô —
  // chưa chọn gì (`null`) thì skin thật là của thương hiệu host, và ô đó mới là
  // ô người dùng đang nhìn thấy khắp app.
  const activeSkinId = resolveSkinId({ themePreset, hostBrandId: brand.id });

  const close = () => setAnchor(null);
  const handleSignOut = async () => {
    close();
    await signOut();
    router.push(HOME);
    router.refresh();
  };

  return (
    <>
      <Tooltip title={user.name || user.email}>
        <IconButton onClick={(e) => setAnchor(e.currentTarget)} size="small" sx={{ p: 0.25 }}>
          <Badge
            overlap="circular"
            anchorOrigin={{ vertical: "top", horizontal: "right" }}
            badgeContent={
              planText ? (
                <Box
                  component="span"
                  sx={{
                    fontSize: "8px",
                    fontWeight: 700,
                    lineHeight: 1,
                    color: badgeColor,
                    border: `1px solid ${badgeColor}`,
                    bgcolor: "background.paper",
                    borderRadius: "var(--lh-radius-xs)",
                    px: 0.5,
                    py: 0.2,
                    letterSpacing: "0.03em",
                    whiteSpace: "nowrap",
                    transform: "translate(2px, -2px)",
                    boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
                  }}
                >
                  {planText}
                </Box>
              ) : null
            }
          >
            <Avatar
              src={user.image || undefined}
              sx={{
                width: 32,
                height: 32,
                bgcolor: "primary.main",
                fontSize: "var(--lh-text-md)",
                ...(ring
                  ? { border: `2px solid ${ring.border}`, boxShadow: `0 0 0 2px ${ring.glow}` }
                  : {}),
              }}
            >
              {!user.image && initial}
            </Avatar>
          </Badge>
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={close}>
        {user.role === "admin" ? (
          <MenuItem
            onClick={() => {
              close();
              router.push("/admin");
            }}
          >
            <ListItemIcon>
              <GearIcon size={20} />
            </ListItemIcon>
            {t("header.admin")}
          </MenuItem>
        ) : null}
        {user.role === "teacher" || user.role === "admin" ? (
          <MenuItem
            onClick={() => {
              close();
              router.push("/teach");
            }}
          >
            <ListItemIcon>
              <GraduationCapIcon size={20} />
            </ListItemIcon>
            {t("header.manageTeaching")}
          </MenuItem>
        ) : null}
        {user.role === "teacher" ? null : (
          <MenuItem
            onClick={() => {
              close();
              router.push("/my-learning");
            }}
          >
            <ListItemIcon>
              <BookOpenIcon size={20} />
            </ListItemIcon>
            {t("header.myLearning")}
          </MenuItem>
        )}
        <MenuItem
          onClick={() => {
            close();
            router.push("/notification");
          }}
        >
          <ListItemIcon>
            <BellIcon size={20} />
          </ListItemIcon>
          {t("notifications.title")}
        </MenuItem>
        <MenuItem
          onClick={() => {
            close();
            router.push(AUTH.routes.account);
          }}
        >
          <ListItemIcon>
            <UserCircleIcon size={20} />
          </ListItemIcon>
          {t("header.account")}
        </MenuItem>
        <MenuItem
          onClick={() => {
            close();
            router.push("/help");
          }}
        >
          <ListItemIcon>
            <HelpIcon size={20} />
          </ListItemIcon>
          {t("header.help")}
        </MenuItem>
        <Divider />
        <MenuItem
          onClick={() => {
            close();
            router.push("/account/theme");
          }}
        >
          <ListItemIcon>
            <PaletteIcon size={20} />
          </ListItemIcon>
          <ListItemText>{t("themes.label")}</ListItemText>
          <Box sx={{ display: "flex", gap: 0.4, mx: 1.5 }}>
            {THEME_IDS.map((id) => (
              <Box
                key={id}
                sx={{
                  width: 11,
                  height: 11,
                  borderRadius: "calc(var(--lh-radius-xs) / 2)",
                  bgcolor: THEMES[id].skin.semantic.primary.main,
                  ...(id === activeSkinId
                    ? { outline: "2px solid", outlineColor: "text.primary", outlineOffset: "1px" }
                    : {}),
                }}
              />
            ))}
          </Box>
          <Box sx={{ display: "flex", color: "text.secondary", transform: "rotate(-90deg)" }}>
            <ChevronIcon size={16} />
          </Box>
        </MenuItem>
        <Divider />
        {user.role !== "admin" ? (
          <MenuItem
            onClick={() => {
              close();
              setRoleSwitchOpen(true);
            }}
          >
            <ListItemIcon>
              {user.role === "teacher" ? (
                <BookOpenIcon size={20} />
              ) : (
                <GraduationCapIcon size={20} />
              )}
            </ListItemIcon>
            {user.role === "teacher"
              ? t("account.roleSwitch.switchToStudent")
              : t("account.roleSwitch.switchToTeacher")}
          </MenuItem>
        ) : null}
        <Divider />
        <MenuItem onClick={handleSignOut}>
          <ListItemIcon>
            <LogInIcon size={20} />
          </ListItemIcon>
          {t("common.signOut")}
        </MenuItem>
        <Divider />
        <Box
          onClick={handleVersionClick}
          sx={{
            fontSize: "var(--lh-text-2xs)",
            color: "text.secondary",
            fontFamily: "var(--font-mono)",
            textAlign: "center",
            userSelect: "none",
            opacity: 0.8,
            cursor: "pointer",
            py: 0.5,
            transition: "all 0.15s ease",
            "&:hover": {
              opacity: 1,
              color: "primary.main",
            },
          }}
        >
          {process.env.NEXT_PUBLIC_APP_VERSION || "v1.0.0"}
        </Box>
      </Menu>

      <ModernDialog
        open={easterEggOpen}
        onClose={() => setEasterEggOpen(false)}
        title={t("header.easterEggTitle", { brand: brand.siteName })}
        icon={<SparkleIcon size={22} />}
        showClose
        maxWidth="xs"
      >
        <Box sx={{ textAlign: "center", py: 1 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5, lineHeight: 1.6 }}>
            {t("header.easterEggDesc")}
          </Typography>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              bgcolor: "action.hover",
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 2,
              px: 2,
              py: 1,
            }}
          >
            <Typography
              sx={{
                fontFamily: "var(--font-mono)",
                fontWeight: 700,
                fontSize: "1.1rem",
                letterSpacing: "1.5px",
                color: "primary.main",
              }}
            >
              HELLO_WORLD!
            </Typography>
            <ModernCopyButton value="HELLO_WORLD!" successMessage={t("header.easterEggCopied")} />
          </Box>
        </Box>
      </ModernDialog>

      {user.role !== "admin" && (
        <RoleSwitchModal
          open={roleSwitchOpen}
          onClose={() => setRoleSwitchOpen(false)}
          targetRole={user.role === "teacher" ? "student" : "teacher"}
        />
      )}
    </>
  );
}
