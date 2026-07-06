"use client";

import { Button } from "@mui/material";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * "My Learning" header link — the one nav affordance on the otherwise menu-less
 * header. Shown only to signed-in non-teacher users (teachers author, they
 * don't learn — D-150 — so this area is always empty for them); hidden on
 * small screens (the avatar dropdown carries the same link there). Renders
 * nothing while the session is resolving, to avoid a flash.
 */
export default function HeaderMyLearningLink() {
  const { t } = useTranslation();
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading || !isAuthenticated || user?.role === "teacher") return null;

  return (
    <Button
      component={Link}
      href="/my-learning"
      size="small"
      sx={{
        display: { xs: "none", md: "inline-flex" },
        color: "text.primary",
        fontWeight: 600,
        textTransform: "none",
        "&:hover": { color: "primary.main", backgroundColor: "transparent" },
      }}
    >
      {t("header.myLearning")}
    </Button>
  );
}
