"use client";

import Link from "next/link";
import { Box } from "@mui/material";
import type { ReactNode } from "react";

export interface AdminBreadcrumb {
  label: string;
  href?: string;
}

export interface AdminPageHeaderProps {
  title: string;
  count?: number | string;
  description?: string;
  breadcrumbs?: AdminBreadcrumb[];
  actions?: ReactNode;
}

export default function AdminPageHeader({
  title,
  count,
  description,
  breadcrumbs,
  actions,
}: AdminPageHeaderProps) {
  const hasCount = count !== undefined && count !== null && count !== "";

  return (
    <Box sx={{ mb: 2 }}>
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 0.75,
            mb: 1,
            fontSize: "var(--lh-text-xs)",
            color: "text.secondary",
          }}
        >
          {breadcrumbs.map((crumb, index) => (
            <Box
              key={`${crumb.label}-${index}`}
              sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}
            >
              {index > 0 ? (
                <Box component="span" aria-hidden="true" sx={{ color: "text.secondary" }}>
                  ›
                </Box>
              ) : null}
              {crumb.href ? (
                <Box
                  component={Link}
                  href={crumb.href}
                  sx={{
                    color: "inherit",
                    textDecoration: "none",
                    "&:hover": { color: "text.primary", textDecoration: "underline" },
                  }}
                >
                  {crumb.label}
                </Box>
              ) : (
                <Box component="span">{crumb.label}</Box>
              )}
            </Box>
          ))}
        </Box>
      ) : null}

      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 1 }}>
        <Box sx={{ minWidth: 0 }}>
          <Box
            component="h1"
            sx={{
              m: 0,
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: (theme) => theme.typography.h4.fontSize,
              letterSpacing: "-0.02em",
              lineHeight: 1.2,
            }}
          >
            {title}
            {hasCount ? (
              <Box
                component="span"
                sx={{
                  ml: 1,
                  fontSize: "var(--lh-text-sm)",
                  fontWeight: 500,
                  color: "text.secondary",
                }}
              >
                {count}
              </Box>
            ) : null}
          </Box>
          {description ? (
            <Box sx={{ mt: 0.5, fontSize: "var(--lh-text-sm)", color: "text.secondary" }}>
              {description}
            </Box>
          ) : null}
        </Box>

        {actions ? (
          <Box
            sx={{
              ml: "auto",
              display: "flex",
              alignItems: "flex-end",
              gap: 1,
              flexWrap: "wrap",
              flexBasis: { xs: "auto", sm: "auto" },
              "& .lh-admin-btn-label": {
                display: { xs: "none", sm: "inline" },
              },
              "& .MuiButton-root": {
                minWidth: { xs: 36, sm: "auto" },
                px: { xs: 1, sm: 1.5 },
                "& .MuiButton-startIcon": {
                  mr: { xs: 0, sm: 1 },
                  ml: { xs: 0, sm: -0.5 },
                },
              },
            }}
          >
            {actions}
          </Box>
        ) : null}
      </Box>
    </Box>
  );
}
