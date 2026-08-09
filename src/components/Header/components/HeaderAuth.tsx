"use client";

import {
  BellIcon,
  BookOpenIcon,
  CheckIcon,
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
  ListSubheader,
  Menu,
  MenuItem,
  Radio,
  Tooltip,
} from "@mui/material";
import { useTheme as useMuiTheme } from "@mui/material/styles";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import { AUTH, HOME } from "@/configs/constants";
import { useAuth } from "@/contexts/AuthContext";
import { useEntitlements } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { PATTERN_INTENSITIES, type PatternIntensity } from "@/styles/page-pattern";
import { THEME_IDS, THEMES } from "@/themes/registry";
import { useThemePreference } from "@/themes/ThemePreferenceContext";

// Tier accent for the header avatar: pine ring for premium, straw-gold ring for
// ultra (free → no ring) — same tier colors as PlanIcon on /pricing (premium =
// primary, ultra = warning/straw, the paid-tier identity color).

/**
 * Header auth control: a sign-in button when anonymous, an account menu when
 * signed in. Renders nothing while the session is resolving to avoid a flash.
 */
export default function HeaderAuth() {
  const router = useRouter();
  const { t } = useTranslation();
  const { user, isLoading, isAuthenticated, signOut } = useAuth();
  const { planKey } = useEntitlements();
  const { themePreset, setThemePreset, patternIntensity, setPatternIntensity } =
    useThemePreference();
  const snackbar = useSnackbar();
  const muiTheme = useMuiTheme();
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);

  if (isLoading) return null;

  if (!isAuthenticated || !user) {
    return (
      <Button
        component="a"
        href={AUTH.routes.signIn}
        size="small"
        variant="outlined"
        startIcon={<LogInIcon size={16} />}
        sx={{ borderColor: "divider", color: "text.primary" }}
      >
        {t("common.signIn")}
      </Button>
    );
  }

  const initial = (user.name || user.email).trim().charAt(0).toUpperCase();
  const paletteVars = (muiTheme.vars || muiTheme).palette;
  const tier =
    planKey === "premium" ? paletteVars.primary : planKey === "ultra" ? paletteVars.warning : null;
  const ring = tier ? { border: tier.main, glow: `rgba(${tier.mainChannel} / 0.55)` } : undefined;
  const planText = planKey === "premium" ? "PREM" : planKey === "ultra" ? "ULTRA" : null;
  const badgeColor = tier?.main ?? paletteVars.warning.main;

  const close = () => setAnchor(null);
  const handleSignOut = async () => {
    close();
    await signOut();
    router.push(HOME);
    router.refresh();
  };

  // Theme-skin switcher (D-181, D-356 Phase 3 Decision A1): available for all users.
  // Setting persists via account API; context update repaints themed subtrees instantly.
  const chooseTheme = async (id: string | null) => {
    const prev = themePreset;
    setThemePreset(id); // optimistic
    close();
    try {
      const res = await fetch("/api/account/theme", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ themePreset: id }),
      });
      if (!res.ok) throw new Error("failed");
    } catch {
      setThemePreset(prev); // rollback
      snackbar.error(t("common.errors.generic"));
    }
  };

  // Độ đậm hoa văn nền (D-360). Gửi RIÊNG `patternIntensity` — không kèm
  // `themePreset` — vì route chỉ ghi những khoá thực sự có mặt; gửi kèm sẽ biến
  // một thao tác đổi hoa văn thành hai lần ghi.
  const choosePattern = async (value: PatternIntensity) => {
    const prev = patternIntensity;
    setPatternIntensity(value); // optimistic
    close();
    try {
      const res = await fetch("/api/account/theme", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patternIntensity: value }),
      });
      if (!res.ok) throw new Error("failed");
    } catch {
      setPatternIntensity(prev); // rollback
      snackbar.error(t("common.errors.generic"));
    }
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
                    borderRadius: "10px",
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
                fontSize: 14,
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
        <ListSubheader
          disableSticky
          sx={{
            bgcolor: "transparent",
            lineHeight: 2.2,
            display: "flex",
            alignItems: "center",
            gap: 0.75,
            color: "text.secondary",
          }}
        >
          <PaletteIcon size={16} />
          {t("themes.label")}
        </ListSubheader>
        <MenuItem selected={!themePreset} onClick={() => chooseTheme(null)} dense>
          <ListItemIcon>
            {!themePreset ? <CheckIcon size={20} /> : <Radio size="small" checked={false} />}
          </ListItemIcon>
          <ListItemText>{t("themes.default")}</ListItemText>
        </MenuItem>
        {THEME_IDS.map((id) => (
          <MenuItem key={id} selected={themePreset === id} onClick={() => chooseTheme(id)} dense>
            <ListItemIcon>
              {themePreset === id ? (
                <CheckIcon size={20} />
              ) : (
                <Radio size="small" checked={false} />
              )}
            </ListItemIcon>
            <ListItemText>{t(THEMES[id].nameKey)}</ListItemText>
          </MenuItem>
        ))}
        {/* Hoa văn nền (D-360) — cùng menu với bộ giao diện vì cùng là "trông
            như thế nào", nhưng là một trục riêng: bộ giao diện quyết định HÌNH
            hoa văn, ba nấc này quyết định ĐỘ ĐẬM. Không có cổng tier (D-356 A1). */}
        <ListSubheader
          disableSticky
          sx={{
            bgcolor: "transparent",
            lineHeight: 2.2,
            display: "flex",
            alignItems: "center",
            gap: 0.75,
            color: "text.secondary",
          }}
        >
          <SparkleIcon size={16} />
          {t("themes.pattern.label")}
        </ListSubheader>
        {PATTERN_INTENSITIES.map((value) => (
          <MenuItem
            key={value}
            selected={patternIntensity === value}
            onClick={() => choosePattern(value)}
            dense
          >
            <ListItemIcon>
              {patternIntensity === value ? (
                <CheckIcon size={20} />
              ) : (
                <Radio size="small" checked={false} />
              )}
            </ListItemIcon>
            <ListItemText>{t(`themes.pattern.${value}`)}</ListItemText>
          </MenuItem>
        ))}
        <Divider />
        <MenuItem onClick={handleSignOut}>
          <ListItemIcon>
            <LogInIcon size={20} />
          </ListItemIcon>
          {t("common.signOut")}
        </MenuItem>
      </Menu>
    </>
  );
}
