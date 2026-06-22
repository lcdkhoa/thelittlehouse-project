"use client";

import { AccountCircleOutlined, Login, SchoolOutlined } from "@mui/icons-material";
import { Avatar, Button, IconButton, ListItemIcon, Menu, MenuItem, Tooltip } from "@mui/material";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AUTH, DEFAULT_ROUTE } from "@/configs/constants";
import { useAuth } from "@/contexts/AuthContext";

/**
 * Header auth control: a sign-in button when anonymous, an account menu when
 * signed in. Renders nothing while the session is resolving to avoid a flash.
 */
export default function HeaderAuth() {
  const router = useRouter();
  const { user, isLoading, isAuthenticated, signOut } = useAuth();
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
        Đăng nhập
      </Button>
    );
  }

  const initial = (user.name || user.email).trim().charAt(0).toUpperCase();

  const close = () => setAnchor(null);
  const handleSignOut = async () => {
    close();
    await signOut();
    router.push(DEFAULT_ROUTE);
    router.refresh();
  };

  return (
    <>
      <Tooltip title={user.name || user.email}>
        <IconButton onClick={(e) => setAnchor(e.currentTarget)} size="small" sx={{ p: 0.25 }}>
          <Avatar sx={{ width: 32, height: 32, bgcolor: "primary.main", fontSize: 14 }}>
            {initial}
          </Avatar>
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={close}>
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
            Quản lý giảng dạy
          </MenuItem>
        ) : null}
        <MenuItem
          onClick={() => {
            close();
            router.push(AUTH.routes.account);
          }}
        >
          <ListItemIcon>
            <AccountCircleOutlined fontSize="small" />
          </ListItemIcon>
          Tài khoản
        </MenuItem>
        <MenuItem onClick={handleSignOut}>
          <ListItemIcon>
            <Login fontSize="small" />
          </ListItemIcon>
          Đăng xuất
        </MenuItem>
      </Menu>
    </>
  );
}
