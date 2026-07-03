"use client";

import { Favorite, FavoriteBorder } from "@mui/icons-material";
import { IconButton, Tooltip, type SxProps, type Theme } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import { AUTH } from "@/configs/constants";
import { useAuth } from "@/contexts/AuthContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * ModernFavoriteButton — the shared course-bookmark heart. Optimistic toggle
 * against POST/DELETE /api/courses/[id]/favorite (server-persisted; the API
 * enforces view access so private courses can't be probed). Anonymous users
 * are sent to sign-in. Safe inside a linked card: clicks never propagate.
 * The filled heart wears Son (secondary) — the brand's celebration accent.
 */
export default function ModernFavoriteButton({
  courseId,
  initialFavorited = false,
  size = "small",
  sx,
}: {
  courseId: string;
  initialFavorited?: boolean;
  size?: "small" | "medium";
  sx?: SxProps<Theme>;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const snackbar = useSnackbar();
  const { isAuthenticated } = useAuth();
  const [favorited, setFavorited] = useState(initialFavorited);
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    if (!isAuthenticated) {
      router.push(AUTH.routes.signIn);
      return;
    }
    if (busy) return;
    const next = !favorited;
    setFavorited(next); // optimistic — revert on failure
    setBusy(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/favorite`, {
        method: next ? "POST" : "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error();
    } catch {
      setFavorited(!next);
      snackbar.error(t("common.favoriteError"));
    } finally {
      setBusy(false);
    }
  };

  const label = favorited ? t("common.unfavorite") : t("common.favorite");
  const iconSize = size === "small" ? 18 : 22;

  return (
    <Tooltip title={label}>
      <IconButton
        size={size}
        aria-label={label}
        aria-pressed={favorited}
        onClick={(e) => {
          // Usable inside linked cards — never trigger the surrounding <Link>.
          e.preventDefault();
          e.stopPropagation();
          void toggle();
        }}
        sx={sx}
      >
        {favorited ? (
          <Favorite sx={{ fontSize: iconSize, color: "secondary.main" }} />
        ) : (
          <FavoriteBorder sx={{ fontSize: iconSize }} />
        )}
      </IconButton>
    </Tooltip>
  );
}
