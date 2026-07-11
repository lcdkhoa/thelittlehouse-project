"use client";

import { Box, Divider, Typography } from "@mui/material";
import { useState } from "react";
import ModernButton from "@/components/ModernButton";
import { DEFAULT_ROUTE } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { authClient } from "@/lib/auth-client";

/**
 * OAuth sign-in buttons. Each provider renders only when its public flag is set
 * (`NEXT_PUBLIC_AUTH_GOOGLE` / `NEXT_PUBLIC_AUTH_MICROSOFT` = "true"), which must
 * mirror the server-side credentials in src/lib/auth-server.ts. Renders nothing
 * (and no divider) when neither is enabled.
 */
export default function SocialButtons({ disabled, label }: { disabled?: boolean; label?: string }) {
  const { t } = useTranslation();
  const [pending, setPending] = useState<string | null>(null);

  const google = process.env.NEXT_PUBLIC_AUTH_GOOGLE === "true";
  const microsoft = process.env.NEXT_PUBLIC_AUTH_MICROSOFT === "true";
  if (!google && !microsoft) return null;

  const handle = async (provider: "google" | "microsoft") => {
    setPending(provider);
    try {
      await authClient.signIn.social({ provider, callbackURL: DEFAULT_ROUTE });
    } finally {
      setPending(null);
    }
  };

  return (
    <Box>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
        {google ? (
          <ModernButton
            buttonVariant="secondary"
            fullWidth
            disabled={disabled || pending !== null}
            onClick={() => handle("google")}
            sx={{ color: "text.primary", borderColor: "divider" }}
          >
            {pending === "google" ? t("auth.social.redirecting") : t("auth.social.continueGoogle")}
          </ModernButton>
        ) : null}
        {microsoft ? (
          <ModernButton
            buttonVariant="secondary"
            fullWidth
            disabled={disabled || pending !== null}
            onClick={() => handle("microsoft")}
            sx={{ color: "text.primary", borderColor: "divider" }}
          >
            {pending === "microsoft"
              ? t("auth.social.redirecting")
              : t("auth.social.continueMicrosoft")}
          </ModernButton>
        ) : null}
      </Box>
      <Divider sx={{ my: 2.5 }}>
        <Typography variant="caption" color="text.secondary">
          {label ?? t("auth.social.or")}
        </Typography>
      </Divider>
    </Box>
  );
}
