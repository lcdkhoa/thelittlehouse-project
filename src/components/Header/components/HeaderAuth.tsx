"use client";

import {
  AccountCircleOutlined,
  AdminPanelSettingsOutlined,
  Login,
  MenuBookOutlined,
  NotificationsNoneOutlined,
  SchoolOutlined,
} from "@mui/icons-material";
import {
  Avatar,
  Badge,
  Box,
  Button,
  IconButton,
  ListItemIcon,
  Menu,
  MenuItem,
  Tooltip,
} from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import { AUTH, HOME } from "@/configs/constants";
import { useAuth } from "@/contexts/AuthContext";
import { useEntitlements } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";

// Tier accent for the header avatar: a gold ring for premium, a diamond-blue
// ring for ultra (free → no ring). The small corner badge reuses PlanIcon so it
// matches the tier icons on /pricing.
const TIER_RING: Record<string, { border: string; glow: string }> = {
  premium: { border: "#E3B341", glow: "rgba(227, 179, 65, 0.55)" },
  ultra: { border: "#39C0E0", glow: "rgba(57, 192, 224, 0.55)" },
};

/**
 * Header auth control: a sign-in button when anonymous, an account menu when
 * signed in. Renders nothing while the session is resolving to avoid a flash.
 */
export default function HeaderAuth() {
  const router = useRouter();
  const { t } = useTranslation();
  const { user, isLoading, isAuthenticated, signOut } = useAuth();
  const { planKey } = useEntitlements();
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
  const ring = TIER_RING[planKey];
  const planText = planKey === "premium" ? "PREM" : planKey === "ultra" ? "ULTRA" : null;
  const badgeColor = planKey === "premium" ? "#E3B341" : "#39C0E0";
  const badgeBg = planKey === "premium" ? "rgba(227, 179, 65, 0.08)" : "rgba(57, 192, 224, 0.08)";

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
                    bgcolor: "white",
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
