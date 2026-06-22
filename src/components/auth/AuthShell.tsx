"use client";

import { Box, Paper, Typography } from "@mui/material";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { HOME } from "@/configs/constants";

/**
 * Centered card layout shared by the auth pages (login / signup / verify).
 * Lumen-styled via theme tokens — no hardcoded colors.
 */
export default function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Box
      sx={{
        minHeight: "calc(100vh - 64px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        px: 2,
        py: 6,
        bgcolor: "background.default",
      }}
    >
      <Box sx={{ width: "100%", maxWidth: 420 }}>
        <Box sx={{ display: "flex", justifyContent: "center", mb: 3 }}>
          <Link href={HOME} aria-label="Home">
            <Image
              src="/icon.ico"
              alt="Logo"
              width={44}
              height={44}
              style={{ objectFit: "contain" }}
            />
          </Link>
        </Box>

        <Paper
          elevation={2}
          sx={{
            p: { xs: 3, sm: 4 },
            borderRadius: "20px",
            border: "1px solid",
            borderColor: "divider",
          }}
        >
          <Typography variant="h4" sx={{ mb: subtitle ? 0.5 : 2.5, textAlign: "center" }}>
            {title}
          </Typography>
          {subtitle ? (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3, textAlign: "center" }}>
              {subtitle}
            </Typography>
          ) : null}
          {children}
        </Paper>

        {footer ? (
          <Box sx={{ mt: 3, textAlign: "center" }}>
            <Typography variant="body2" color="text.secondary">
              {footer}
            </Typography>
          </Box>
        ) : null}
      </Box>
    </Box>
  );
}
