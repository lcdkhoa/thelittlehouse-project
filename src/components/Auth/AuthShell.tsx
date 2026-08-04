"use client";

import { Box, Typography } from "@mui/material";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { useBrand } from "@/brands/BrandContext";
import HeaderLanguageToggle from "@/components/Header/components/HeaderLanguageToggle";
import { HOME } from "@/configs/constants";
import AuthBrandPanel from "./AuthBrandPanel";
import { DEFAULT_AUTH_PANEL, type AuthPanelKey } from "./authPanels";

/**
 * Split-panel layout shared by every auth route (login / signup / onboarding /
 * forgot / reset / verify / link-device): a branded mascot half on the left and
 * the form on the right.
 *
 * The global site header is hidden on these routes (`Header/visibility.ts`), so
 * this shell owns the two controls it would otherwise have taken away — the
 * home logo and the VI/EN toggle. They sit in the RIGHT half on purpose: the
 * left panel disappears below `md`, and losing the language switch on a phone
 * would be a regression, not a redesign.
 *
 * All color/spacing comes from theme tokens (`--lh-auth-gradient` for the wash).
 */
export default function AuthShell({
  title,
  subtitle,
  children,
  footer,
  panel = DEFAULT_AUTH_PANEL,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Which mascot + tagline the left panel shows. See `authPanels.ts`. */
  panel?: AuthPanelKey;
}) {
  const brand = useBrand();
  const logoSrc = brand.assets.logo ?? brand.assets.favicon;

  return (
    <Box
      sx={{
        display: "flex",
        minHeight: "100vh",
        // Mobile browsers shrink the viewport as their toolbars slide away;
        // 100vh keeps the taller value and leaves a dead scroll strip below the
        // form. dvh tracks the real height where it's supported.
        "@supports (min-height: 100dvh)": { minHeight: "100dvh" },
        // Same linen ground the landing page sits on (`Landing/index.tsx:56`),
        // not paper-white: the auth pages are a page, not a card.
        bgcolor: "background.default",
      }}
    >
      <AuthBrandPanel panel={panel} />

      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          bgcolor: "background.default",
        }}
      >
        {/* Top row — home logo + language toggle. */}
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 2,
            px: { xs: 2.5, sm: 4 },
            py: 2,
          }}
        >
          <Box
            component={Link}
            href={HOME}
            aria-label={brand.siteName}
            sx={{
              display: "inline-flex",
              alignItems: "center",
              gap: 1,
              textDecoration: "none",
              color: "text.primary",
            }}
          >
            {logoSrc ? (
              <Image
                src={logoSrc}
                alt=""
                width={32}
                height={32}
                style={{ objectFit: "contain", borderRadius: 8 }}
              />
            ) : null}
            <Typography
              variant="subtitle1"
              sx={{ fontFamily: "var(--font-display)", fontWeight: 700 }}
            >
              {brand.siteName}
            </Typography>
          </Box>
          <HeaderLanguageToggle />
        </Box>

        {/* Form column — vertically centered in the remaining space. */}
        <Box
          sx={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            px: { xs: 2.5, sm: 5 },
            pt: 2,
            pb: { xs: 5, sm: 8 },
          }}
        >
          <Box
            sx={{
              width: "100%",
              maxWidth: 400,
              animation: "lhAuthSlideUp 0.4s ease-out",
              "@keyframes lhAuthSlideUp": {
                from: { opacity: 0, transform: "translateY(16px)" },
                to: { opacity: 1, transform: "translateY(0)" },
              },
              "@media (prefers-reduced-motion: reduce)": { animation: "none" },
            }}
          >
            <Typography variant="h4" sx={{ mb: subtitle ? 0.75 : 3 }}>
              {title}
            </Typography>
            {subtitle ? (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 4, lineHeight: 1.5 }}>
                {subtitle}
              </Typography>
            ) : null}

            {children}

            {footer ? (
              <Box sx={{ mt: 3.5, textAlign: "center" }}>
                <Typography variant="body2" color="text.secondary">
                  {footer}
                </Typography>
              </Box>
            ) : null}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
