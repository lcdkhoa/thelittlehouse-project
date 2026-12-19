"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import ImagePickerDialog from "@/components/Media/ImagePickerDialog";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernStubCard from "@/components/ModernStubCard";
import { ArrowIcon, ImageIcon } from "@/components/icons";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import type { AccountTicketData } from "@/lib/account-ticket";
import { formatDate } from "@/utils/format";
import { ticketVariant } from "./ticket-variant";

export interface ProfileTicketProps {
  data: AccountTicketData;
}

export default function ProfileTicket({ data }: ProfileTicketProps) {
  const { t, locale } = useTranslation();
  const { user, refetchSession } = useAuth();
  const snackbar = useSnackbar();

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [avatarUrl, setAvatarUrl] = useState(user?.image ?? "");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);

  useEffect(() => {
    setAvatarUrl(user?.image ?? "");
  }, [user?.image]);

  const {
    formError,
    formErrorProps,
    applyError,
    reset: resetErrors,
  } = useFormErrors({
    t,
    idPrefix: "profile-ticket",
    onSystemError: (message) => snackbar.error(message),
    fallbacks: {
      form: t("account.profile.avatarFailed"),
      system: t("account.profile.avatarFailed"),
    },
  });

  const handleAvatarPicked = async (image: { url: string }) => {
    setAvatarPickerOpen(false);
    setUploadingAvatar(true);
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: image.url }),
      });
      const json = await res.json();
      if (json.success) {
        setAvatarUrl(image.url);
        await refetchSession();
        snackbar.success(t("account.profile.saved"));
      } else {
        applyError(json, res.status, {
          form: t("account.profile.avatarFailed"),
          system: t("account.profile.avatarFailed"),
        });
      }
    } catch {
      snackbar.error(t("errors.network"));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const displayName = user?.name || user?.email || "";
  const initials = (user?.name || user?.email || "?")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const variant = ticketVariant(data);

  const avatarActionLabel = uploadingAvatar
    ? t("common.processing")
    : t("account.ticket.changeAvatar");

  const stubContent = (() => {
    if (variant === "paid") {
      return (
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            gap: 1.5,
            height: "100%",
            justifyContent: "space-between",
          }}
        >
          <Typography
            sx={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: "var(--lh-text-xl)",
              letterSpacing: "-0.01em",
            }}
          >
            {data.planName}
          </Typography>
          <Box>
            {data.seats && (
              <Typography sx={{ fontSize: "var(--lh-text-sm)", fontWeight: 600 }}>
                {t("account.ticket.seats", { used: data.seats.used, limit: data.seats.limit })}
              </Typography>
            )}
            {data.tierExpiresAt && (
              <Typography sx={{ fontSize: "var(--lh-text-xs)", opacity: 0.85, mt: 0.5 }}>
                {data.phase === "grace"
                  ? data.graceEndsAt
                    ? t("account.ticket.graceUntil", {
                        date: mounted ? formatDate(data.graceEndsAt, locale) : "",
                      })
                    : t("account.payment.graceExpiredSoon", {
                        date: mounted ? formatDate(data.tierExpiresAt, locale) : "",
                      })
                  : t("account.ticket.renewBy", {
                      date: mounted ? formatDate(data.tierExpiresAt, locale) : "",
                    })}
              </Typography>
            )}
          </Box>
        </Box>
      );
    }

    if (variant === "free") {
      return (
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            gap: 1.5,
            height: "100%",
            justifyContent: "space-between",
          }}
        >
          <Typography
            sx={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: "var(--lh-text-xl)",
            }}
          >
            {data.planName}
          </Typography>
          {data.seats?.limit != null && (
            <Typography sx={{ fontSize: "var(--lh-text-xs)", color: "text.secondary" }}>
              {t("account.ticket.freeLine", { n: data.seats.limit })}
            </Typography>
          )}
          <ModernButton
            component={Link}
            href="/pricing"
            buttonVariant="secondary"
            size="small"
            endIcon={<ArrowIcon aria-hidden />}
          >
            {t("account.ticket.viewPlans")}
          </ModernButton>
        </Box>
      );
    }

    if (variant === "student") {
      return (
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            height: "100%",
          }}
        >
          <Typography sx={{ fontSize: "var(--lh-text-sm)", color: "text.secondary" }}>
            {t("account.ticket.studentFree")}
          </Typography>
        </Box>
      );
    }

    if (variant === "admin") {
      return (
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            height: "100%",
          }}
        >
          <Typography sx={{ fontSize: "var(--lh-text-sm)", color: "text.secondary" }}>
            {t("account.ticket.adminNoPlan")}
          </Typography>
        </Box>
      );
    }

    // role-only
    return (
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          height: "100%",
        }}
      >
        <Typography sx={{ fontSize: "var(--lh-text-sm)", fontWeight: 600 }}>
          {t(`account.role.${data.role}`)}
        </Typography>
      </Box>
    );
  })();

  return (
    <Box>
      {formError && (
        <ModernAlert severity="error" onClose={resetErrors} sx={{ mb: 2 }} {...formErrorProps}>
          {formError}
        </ModernAlert>
      )}

      <ModernStubCard
        tone={variant === "paid" ? "foil" : "plain"}
        plan={variant === "paid" ? (data.planKey === "ultra" ? "ultra" : "premium") : undefined}
        stub={stubContent}
        aria-label={t("account.profile.title")}
      >
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}>
          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              gap: 2,
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Box sx={{ display: "flex", gap: 2, alignItems: "center", minWidth: 0 }}>
              <Avatar
                src={avatarUrl || undefined}
                sx={{
                  width: 60,
                  height: 60,
                  fontSize: "var(--lh-text-lg)",
                  fontWeight: 700,
                  fontFamily: "var(--font-display)",
                  bgcolor: "primary.main",
                  color: "primary.contrastText",
                  flexShrink: 0,
                }}
              >
                {!avatarUrl && initials}
              </Avatar>
              <Box sx={{ minWidth: 0 }}>
                <Typography
                  component="h2"
                  sx={{
                    fontFamily: "var(--font-display)",
                    fontWeight: 700,
                    fontSize: "var(--lh-text-xl)",
                    lineHeight: 1.2,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {displayName}
                </Typography>
                {user?.email && (
                  <Typography
                    sx={{
                      color: "text.secondary",
                      fontSize: "var(--lh-text-sm)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      mt: 0.5,
                    }}
                  >
                    {user.email}
                  </Typography>
                )}
              </Box>
            </Box>

            <ModernButton
              size="small"
              buttonVariant="secondary"
              disabled={uploadingAvatar}
              loading={uploadingAvatar}
              onClick={() => setAvatarPickerOpen(true)}
              aria-label={avatarActionLabel}
              startIcon={<ImageIcon aria-hidden />}
            >
              {avatarActionLabel}
            </ModernButton>
          </Box>

          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              gap: { xs: 2, sm: 3 },
              pt: 1,
              borderTop: "1px solid",
              borderColor: "divider",
              fontSize: "var(--lh-text-xs)",
              color: "text.secondary",
            }}
          >
            <Box>
              <Typography
                variant="caption"
                sx={{ display: "block", color: "text.secondary", mb: 0.25 }}
              >
                {t("account.role.label")}
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 600, color: "text.primary" }}>
                {t(`account.role.${data.role}`)}
              </Typography>
            </Box>

            {data.memberSince && (
              <Box>
                <Typography
                  variant="caption"
                  sx={{ display: "block", color: "text.secondary", mb: 0.25 }}
                >
                  {t("account.ticket.memberSince", {
                    date: mounted ? formatDate(data.memberSince, locale) : "",
                  })}
                </Typography>
              </Box>
            )}

            {!data.hasPassword && (
              <Box sx={{ alignSelf: "flex-end" }}>
                <Typography variant="body2" sx={{ fontWeight: 600, color: "text.secondary" }}>
                  {t("account.ticket.google")}
                </Typography>
              </Box>
            )}
          </Box>
        </Box>
      </ModernStubCard>

      <ImagePickerDialog
        open={avatarPickerOpen}
        onClose={() => setAvatarPickerOpen(false)}
        confirmLabel={t("account.profile.avatarUpload")}
        uploadEndpoint="/api/account/avatar"
        showLibrary={false}
        onSelect={handleAvatarPicked}
      />
    </Box>
  );
}
