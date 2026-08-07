"use client";

import { Box, Button, CircularProgress, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import { authClient } from "@/lib/auth-client";

/**
 * Global banner shown while an admin is impersonating another user (Better Auth
 * sets `session.impersonatedBy`). Renders nothing otherwise. "Stop" ends the
 * impersonation and returns to the admin console.
 */
export default function ImpersonationBanner() {
  const { data } = authClient.useSession();
  const { t } = useTranslation();
  const router = useRouter();
  const [stopping, setStopping] = useState(false);

  const impersonatedBy = (data?.session as { impersonatedBy?: string | null } | undefined)
    ?.impersonatedBy;
  if (!impersonatedBy) return null;

  const stop = async () => {
    setStopping(true);
    try {
      await authClient.admin.stopImpersonating();
      router.push("/admin/users");
      router.refresh();
      // Deliberately NOT cleared on success (D-347/D8): the navigation is still
      // pending here, and a `finally` re-enabled the button mid-flight — long
      // enough for a second click to fire stopImpersonating again. The banner
      // unmounts once the session refresh lands.
    } catch {
      // The session is intact, so the banner stays: let the admin retry.
      setStopping(false);
    }
  };

  return (
    <Box
      sx={{
        bgcolor: "warning.main",
        color: "warning.contrastText",
        px: 2,
        py: 1,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
        flexWrap: "wrap",
      }}
    >
      <Typography variant="body2">
        {t("admin.impersonating.banner", { email: data?.user?.email ?? "" })}
      </Typography>
      <Button
        size="small"
        variant="outlined"
        color="inherit"
        onClick={stop}
        disabled={stopping}
        startIcon={stopping ? <CircularProgress size={14} color="inherit" /> : undefined}
      >
        {t("admin.impersonating.stop")}
      </Button>
    </Box>
  );
}
