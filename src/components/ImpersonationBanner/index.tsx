"use client";

import { Box, Button, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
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

  const impersonatedBy = (data?.session as { impersonatedBy?: string | null } | undefined)
    ?.impersonatedBy;
  if (!impersonatedBy) return null;

  const stop = async () => {
    await authClient.admin.stopImpersonating();
    router.push("/admin/users");
    router.refresh();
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
      <Button size="small" variant="outlined" color="inherit" onClick={stop}>
        {t("admin.impersonating.stop")}
      </Button>
    </Box>
  );
}
