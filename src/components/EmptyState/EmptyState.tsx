"use client";

import { Box, Button, Typography, useTheme, Tooltip } from "@mui/material";
import { Search, FavoriteBorder, Construction, Inbox, Add } from "@mui/icons-material";
import Link from "next/link";

export type EmptyStateVariant = "no-results" | "empty-favorites" | "coming-soon" | "generic";

interface EmptyStateProps {
  variant?: EmptyStateVariant;
  searchQuery?: string;
  /** Override default title */
  title?: string;
  /** Override default subtitle */
  subtitle?: string;
  /** Optional CTA button */
  action?: {
    label: string;
    onClick?: () => void;
    href?: string;
    isCircular?: boolean;
  };
}

const VARIANTS: Record<
  EmptyStateVariant,
  { icon: React.ElementType; title: string; subtitle: string; color: string; rgb: string }
> = {
  "no-results": {
    icon: Search,
    title: "No results found",
    subtitle: "Try different keywords or clear your filters.",
    color: "#1E88E5",
    rgb: "30, 136, 229",
  },
  "empty-favorites": {
    icon: FavoriteBorder,
    title: "No favorites yet",
    subtitle: "Click the heart icon on any card to save it here.",
    color: "#E91E63",
    rgb: "233, 30, 99",
  },
  "coming-soon": {
    icon: Construction,
    title: "Coming soon",
    subtitle: "This section is under construction. Check back later.",
    color: "#F57C00",
    rgb: "245, 124, 0",
  },
  generic: {
    icon: Inbox,
    title: "Nothing here",
    subtitle: "There's nothing to show right now.",
    color: "#757575",
    rgb: "117, 117, 117",
  },
};

export default function EmptyState({
  variant = "generic",
  searchQuery,
  title,
  subtitle,
  action,
}: EmptyStateProps) {
  const theme = useTheme();
  const preset = VARIANTS[variant];

  const resolvedTitle =
    title ??
    (variant === "no-results" && searchQuery ? `No results for "${searchQuery}"` : preset.title);

  const resolvedSubtitle = subtitle ?? preset.subtitle;

  return (
    <Box
      sx={{
        textAlign: "center",
        py: 8,
        px: 3,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 1.5,
      }}
    >
      {/* Icon */}
      {(() => {
        const IconComponent = preset.icon;
        return (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 72,
              height: 72,
              borderRadius: "24px",
              background: `rgba(${preset.rgb}, ${theme.palette.mode === "dark" ? 0.1 : 0.06})`,
              border: `1px solid rgba(${preset.rgb}, ${theme.palette.mode === "dark" ? 0.2 : 0.12})`,
              color: preset.color,
              mb: 1.5,
              animation: "emptyStateBounce 3s infinite ease-in-out",
              "@keyframes emptyStateBounce": {
                "0%, 100%": { transform: "translateY(0)" },
                "50%": { transform: "translateY(-6px)" },
              },
            }}
          >
            <IconComponent sx={{ fontSize: "2rem" }} />
          </Box>
        );
      })()}

      <Typography
        variant="h6"
        sx={{
          fontWeight: 600,
          color: theme.palette.text.primary,
          opacity: 0.75,
        }}
      >
        {resolvedTitle}
      </Typography>

      <Typography variant="body2" sx={{ color: theme.palette.text.secondary, maxWidth: 320 }}>
        {resolvedSubtitle}
      </Typography>

      {action && (
        action.isCircular ? (
          action.href ? (
            <Link href={action.href} passHref style={{ textDecoration: "none" }}>
              <Tooltip title={action.label}>
                <Button
                  sx={{
                    mt: 2,
                    minWidth: 48,
                    width: 48,
                    height: 48,
                    borderRadius: "50%",
                    backgroundColor: "primary.main",
                    color: "primary.contrastText",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: theme.shadows[2],
                    "&:hover": {
                      backgroundColor: "primary.dark",
                      transform: "scale(1.05)",
                    },
                    transition: "all 0.2s ease-in-out",
                  }}
                >
                  <Add sx={{ fontSize: "1.5rem" }} />
                </Button>
              </Tooltip>
            </Link>
          ) : (
            <Tooltip title={action.label}>
              <Button
                onClick={action.onClick}
                sx={{
                  mt: 2,
                  minWidth: 48,
                  width: 48,
                  height: 48,
                  borderRadius: "50%",
                  backgroundColor: "primary.main",
                  color: "primary.contrastText",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: theme.shadows[2],
                  "&:hover": {
                    backgroundColor: "primary.dark",
                    transform: "scale(1.05)",
                  },
                  transition: "all 0.2s ease-in-out",
                }}
              >
                <Add sx={{ fontSize: "1.5rem" }} />
              </Button>
            </Tooltip>
          )
        ) : (
          action.href ? (
            <Link href={action.href} passHref style={{ textDecoration: "none" }}>
              <Button
                variant="outlined"
                size="small"
                sx={{
                  mt: 1,
                  borderRadius: "10px",
                  textTransform: "none",
                  fontWeight: 600,
                }}
              >
                {action.label}
              </Button>
            </Link>
          ) : (
            <Button
              variant="outlined"
              size="small"
              onClick={action.onClick}
              sx={{
                mt: 1,
                borderRadius: "10px",
                textTransform: "none",
                fontWeight: 600,
              }}
            >
              {action.label}
            </Button>
          )
        )
      )}
    </Box>
  );
}
