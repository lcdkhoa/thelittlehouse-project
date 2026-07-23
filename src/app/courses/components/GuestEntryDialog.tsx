"use client";
import { useState } from "react";
import { Box, Button, Link as MuiLink, Stack, TextField, Typography } from "@mui/material";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * GuestEntryDialog (D-233) — the "Bạn là ai?" gate a guest sees on opening a
 * share link. Two steps: choose (sign in vs continue as guest) → enter a name.
 * The name is for greeting only; the caller stores it via useGuestSession.
 * There is no close affordance — a guest must pick a path to proceed.
 */
export default function GuestEntryDialog({
  open,
  courseTitle,
  loginHref,
  onGuest,
}: {
  open: boolean;
  courseTitle: string;
  loginHref: string;
  onGuest: (name: string) => void;
}) {
  const { t } = useTranslation();
  const [step, setStep] = useState<"choice" | "name">("choice");
  const [name, setName] = useState("");

  const heading = step === "choice" ? t("guest.entry.heading") : t("guest.entry.nameHeading");

  return (
    <ModernDialog open={open} onClose={() => {}} title={heading} showClose={false}>
      {step === "choice" ? (
        <Stack spacing={1.5}>
          <Typography variant="body2" color="text.secondary">
            {courseTitle ? `${courseTitle} · ${t("guest.entry.invited")}` : t("guest.entry.invited")}
          </Typography>
          <MuiLink href={loginHref} underline="none" sx={{ color: "inherit" }}>
            <Box
              sx={{
                border: 1,
                borderColor: "divider",
                borderRadius: 2,
                p: 2,
                "&:hover": { borderColor: "primary.main" },
              }}
            >
              <Typography sx={{ fontWeight: 700 }}>{t("guest.entry.haveAccount")}</Typography>
              <Typography variant="caption" color="text.secondary">
                {t("guest.entry.haveAccountHint")}
              </Typography>
            </Box>
          </MuiLink>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ textAlign: "center", textTransform: "uppercase", letterSpacing: ".1em" }}
          >
            {t("guest.entry.or")}
          </Typography>
          <Box
            role="button"
            tabIndex={0}
            onClick={() => setStep("name")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setStep("name");
              }
            }}
            sx={{
              border: 1,
              borderColor: "divider",
              borderRadius: 2,
              p: 2,
              cursor: "pointer",
              "&:hover": { borderColor: "primary.main" },
            }}
          >
            <Typography sx={{ fontWeight: 700 }}>{t("guest.entry.asGuest")}</Typography>
            <Typography variant="caption" color="text.secondary">
              {t("guest.entry.asGuestHint")}
            </Typography>
          </Box>
        </Stack>
      ) : (
        <Stack spacing={1.5}>
          <Typography variant="body2" color="text.secondary">
            {t("guest.entry.nameHint")}
          </Typography>
          <TextField
            label={t("guest.entry.nameLabel")}
            placeholder={t("guest.entry.namePlaceholder")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && name.trim()) onGuest(name.trim());
            }}
            autoFocus
            fullWidth
          />
          <Button variant="contained" disabled={!name.trim()} onClick={() => onGuest(name.trim())}>
            {t("guest.entry.start")}
          </Button>
          <Button variant="text" size="small" onClick={() => setStep("choice")}>
            {t("guest.entry.back")}
          </Button>
        </Stack>
      )}
    </ModernDialog>
  );
}
