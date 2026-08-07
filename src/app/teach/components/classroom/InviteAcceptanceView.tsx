"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Box, Paper, Stack, Typography } from "@mui/material";
import PageContainer from "@/components/PageContainer";
import ModernButton from "@/components/ModernButton";
import { UsersIcon, CheckCircleIcon, XIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { apiClient } from "@/utils/api-client";

export default function InviteAcceptanceView({
  inviteId,
  courseTitle,
}: {
  inviteId: string;
  courseTitle: string;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  // Keyed by action (D-347/D5): Accept and Decline sit side by side, so one
  // boolean would spin both and lie about which one is running.
  const [busyAction, setBusyAction] = useState<"accept" | "decline" | null>(null);
  const busy = busyAction !== null;

  const respond = async (action: "accept" | "decline") => {
    setBusyAction(action);
    try {
      await apiClient(`/api/teacher-invites/${inviteId}/respond`, "POST", { action });
      if (action === "accept") {
        snackbar.success(t("teach.classroom.coTeachers.acceptSuccess"));
        router.refresh();
      } else {
        snackbar.success(t("teach.classroom.coTeachers.declineSuccess"));
        router.push("/teach");
      }
    } catch (e) {
      snackbar.error(e instanceof Error && e.message ? e.message : t("teach.common.requestFailed"));
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <PageContainer tier="reading">
      <Paper
        elevation={0}
        sx={(theme) => {
          const p = (theme.vars || theme).palette;
          return {
            p: { xs: 4, md: 5 },
            borderRadius: 4,
            border: `1px solid ${p.divider}`,
            // Match the ModernDialog surface idiom: paper→body gradient + a soft
            // primary-tinted shadow, resolved from theme tokens (no hardcoded hex).
            background: `linear-gradient(145deg, ${p.background.paper} 0%, ${p.background.body} 100%)`,
            boxShadow: `0 12px 40px rgba(${p.primary.mainChannel} / 0.1)`,
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          };
        }}
      >
        <Box
          sx={{
            width: 72,
            height: 72,
            borderRadius: "50%",
            backgroundColor: "primary.faint",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            mb: 3,
            color: "primary.main",
          }}
        >
          <UsersIcon size={40} />
        </Box>

        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>
          {t("teach.classroom.coTeachers.inviteTitle")}
        </Typography>

        <Typography variant="body1" color="text.secondary" sx={{ mb: 4, px: 2 }}>
          {t("teach.classroom.coTeachers.inviteText", { course: courseTitle })}
        </Typography>

        <Stack spacing={2} sx={{ width: "100%", maxWidth: 420, mb: 4 }}>
          {/* Can do list */}
          <Stack
            spacing={1.5}
            sx={{ textAlign: "left", p: 2, borderRadius: 2, bgcolor: "action.hover" }}
          >
            <Typography variant="caption" sx={{ fontWeight: 700, color: "success.main" }}>
              {t("teach.classroom.coTeachers.canDo")}
            </Typography>
            <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
              <CheckCircleIcon size={18} sx={{ color: "success.main", mt: 0.25 }} />
              <Typography variant="body2">{t("teach.classroom.coTeachers.canDo1")}</Typography>
            </Stack>
            <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
              <CheckCircleIcon size={18} sx={{ color: "success.main", mt: 0.25 }} />
              <Typography variant="body2">{t("teach.classroom.coTeachers.canDo2")}</Typography>
            </Stack>
            <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
              <CheckCircleIcon size={18} sx={{ color: "success.main", mt: 0.25 }} />
              <Typography variant="body2">{t("teach.classroom.coTeachers.canDo3")}</Typography>
            </Stack>
          </Stack>

          {/* Cannot do list */}
          <Stack
            spacing={1.5}
            sx={{ textAlign: "left", p: 2, borderRadius: 2, bgcolor: "action.hover" }}
          >
            <Typography variant="caption" sx={{ fontWeight: 700, color: "error.main" }}>
              {t("teach.classroom.coTeachers.cannotDo")}
            </Typography>
            <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
              <XIcon size={18} sx={{ color: "error.main", mt: 0.25 }} />
              <Typography variant="body2" color="text.secondary">
                {t("teach.classroom.coTeachers.cannotDo1")}
              </Typography>
            </Stack>
            <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
              <XIcon size={18} sx={{ color: "error.main", mt: 0.25 }} />
              <Typography variant="body2" color="text.secondary">
                {t("teach.classroom.coTeachers.cannotDo2")}
              </Typography>
            </Stack>
            <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
              <XIcon size={18} sx={{ color: "error.main", mt: 0.25 }} />
              <Typography variant="body2" color="text.secondary">
                {t("teach.classroom.coTeachers.cannotDo3")}
              </Typography>
            </Stack>
          </Stack>
        </Stack>

        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={2}
          sx={{ width: "100%", justifyContent: "center" }}
        >
          <ModernButton
            buttonVariant="secondary"
            onClick={() => respond("decline")}
            disabled={busy}
            loading={busyAction === "decline"}
            sx={{ px: 4, py: 1, borderRadius: 2.5, flex: 1, maxWidth: 180 }}
          >
            {t("teach.classroom.coTeachers.decline")}
          </ModernButton>
          <ModernButton
            buttonVariant="primary"
            onClick={() => respond("accept")}
            disabled={busy}
            loading={busyAction === "accept"}
          >
            {t("teach.classroom.coTeachers.accept")}
          </ModernButton>
        </Stack>
      </Paper>
    </PageContainer>
  );
}
