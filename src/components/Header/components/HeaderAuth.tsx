"use client";

import {
  AccountCircleOutlined,
  AdminPanelSettingsOutlined,
  Check,
  HelpOutlineOutlined,
  LockOutlined,
  Login,
  MenuBookOutlined,
  NotificationsNoneOutlined,
  PaletteOutlined,
  SchoolOutlined,
} from "@mui/icons-material";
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
  const { themePreset, canSelect, setThemePreset } = useThemePreference();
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
        startIcon={<Login sx={{ fontSize: 16 }} />}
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

  // Theme-skin switcher (D-181): teachers/admins only. Setting persists via the
  // account API; the context update repaints their themed subtrees instantly.
  const isStaff = user.role === "teacher" || user.role === "admin";
  const chooseTheme = async (id: string | null) => {
    if (!canSelect) return;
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
              <AdminPanelSettingsOutlined fontSize="small" />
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
              <SchoolOutlined fontSize="small" />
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
              <MenuBookOutlined fontSize="small" />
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
            <NotificationsNoneOutlined fontSize="small" />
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
            <AccountCircleOutlined fontSize="small" />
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
            <HelpOutlineOutlined fontSize="small" />
          </ListItemIcon>
          {t("header.help")}
        </MenuItem>
        {isStaff && <Divider />}
        {isStaff && (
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
            <PaletteOutlined sx={{ fontSize: 16 }} />
            {t("themes.label")}
            {!canSelect && (
              <Tooltip title={t("themes.upsellTooltip")}>
                <LockOutlined sx={{ fontSize: 13, ml: "auto", color: "warning.main" }} />
              </Tooltip>
            )}
          </ListSubheader>
        )}
        {isStaff && (
          <MenuItem
            disabled={!canSelect}
            selected={!themePreset}
            onClick={() => chooseTheme(null)}
            dense
          >
            <ListItemIcon>
              {!themePreset ? <Check fontSize="small" /> : <Radio size="small" checked={false} />}
            </ListItemIcon>
            <ListItemText>{t("themes.default")}</ListItemText>
          </MenuItem>
        )}
        {isStaff &&
          THEME_IDS.map((id) => (
            <MenuItem
              key={id}
              disabled={!canSelect}
              selected={themePreset === id}
              onClick={() => chooseTheme(id)}
              dense
            >
              <ListItemIcon>
                {themePreset === id ? (
                  <Check fontSize="small" />
                ) : (
                  <Radio size="small" checked={false} />
                )}
              </ListItemIcon>
              <ListItemText>{t(THEMES[id].nameKey)}</ListItemText>
            </MenuItem>
          ))}
        {isStaff && <Divider />}
        <MenuItem onClick={handleSignOut}>
          <ListItemIcon>
            <Login fontSize="small" />
          </ListItemIcon>
          {t("common.signOut")}
        </MenuItem>
      </Menu>
    </>
  );
}
