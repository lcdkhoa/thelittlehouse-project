"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Box, Checkbox, FormControlLabel, Paper, Stack, Typography } from "@mui/material";
import PageContainer from "@/components/PageContainer";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import { UsersIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { apiClient } from "@/utils/api-client";

interface Coded {
  code: string;
  limit?: number;
  current?: number;
}
interface TransferDetail {
  id: string;
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED" | "EXPIRED";
  keepAsCoTeacher: boolean;
  message: string | null;
  expiresAt: string;
  fromName: string;
  course: { id: string; title: string; excerpt: string; coverImage: string | null };
  enrollmentCount: number;
  blockers: Coded[];
  warnings: Coded[];
  effects: string[];
}

const ERROR_CODES = [
  "OWNER_CHANGED",
  "RECIPIENT_UNAVAILABLE",
  "ALREADY_RESPONDED",
  "EXPIRED",
  "TRANSFER_BLOCKED",
  "NOT_TEACHER",
] as const;

/** Only pass placeholders the message actually has a value for. */
function codeParams(c: Coded): Record<string, number> {
  return {
    ...(c.limit != null ? { limit: c.limit } : {}),
    ...(c.current != null ? { current: c.current } : {}),
  };
}

/**
 * Recipient-side accept screen (D-263). The evaluation shown here is recomputed
 * on load, so what the invitee agrees to is the state at accept time, not at
 * invite time.
 */
export default function OwnerTransferAcceptView({ transferId }: { transferId: string }) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();

  const [detail, setDetail] = useState<TransferDetail | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  // Keyed by action (D-347/D5): Accept and Decline sit side by side, so one
  // boolean would spin both and lie about which one is running.
  const [busyAction, setBusyAction] = useState<"accept" | "decline" | null>(null);
  const busy = busyAction !== null;

  const load = useCallback(async () => {
    try {
      setDetail(await apiClient<TransferDetail>(`/api/owner-transfers/${transferId}`));
    } catch {
      setLoadError(true);
    }
  }, [transferId]);

  useEffect(() => {
    void load();
  }, [load]);

  const respond = async (action: "accept" | "decline") => {
    setBusyAction(action);
    try {
      const res = await apiClient<{ status: string; courseId?: string }>(
        `/api/owner-transfers/${transferId}/respond`,
        "POST",
        { action },
      );
      if (action === "accept" && res.courseId) {
        snackbar.success(t("teach.classroom.ownerTransfer.accept.accepted"));
        router.push(`/teach/courses/${res.courseId}`);
      } else {
        snackbar.success(t("teach.classroom.ownerTransfer.accept.declined"));
        router.push("/teach");
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      const code = ERROR_CODES.find((c) => msg.includes(c));
      snackbar.error(
        code ? t(`teach.classroom.ownerTransfer.errors.${code}`) : t("teach.common.requestFailed"),
      );
      // The invite may have died under us (expired, cancelled, owner changed):
      // reload so the screen stops offering an action that cannot succeed.
      await load();
      setBusyAction(null);
    }
  };

  const shell = (children: ReactNode) => (
    <PageContainer tier="reading">
      <Paper
        elevation={0}
        sx={(theme) => {
          const p = (theme.vars || theme).palette;
          return {
            p: { xs: 4, md: 5 },
            borderRadius: 4,
            border: `1px solid ${p.divider}`,
            background: `linear-gradient(145deg, ${p.background.paper} 0%, ${p.background.body} 100%)`,
            boxShadow: `0 12px 40px rgba(${p.primary.mainChannel} / 0.1)`,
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
        {children}
      </Paper>
    </PageContainer>
  );

  if (loadError) {
    return shell(
      <Stack spacing={2} sx={{ alignItems: "center" }}>
        <Typography variant="body1">
          {t("teach.classroom.ownerTransfer.accept.notPending")}
        </Typography>
        <ModernButton buttonVariant="secondary" onClick={() => router.push("/teach")}>
          {t("teach.classroom.ownerTransfer.accept.backToTeach")}
        </ModernButton>
      </Stack>,
    );
  }

  if (!detail) {
    return shell(
      <Typography variant="body2" color="text.secondary">
        {t("common.loading")}
      </Typography>,
    );
  }

  if (detail.status !== "PENDING") {
    const key =
      detail.status === "ACCEPTED"
        ? "accepted"
        : detail.status === "DECLINED"
          ? "declined"
          : detail.status === "EXPIRED"
            ? "expired"
            : "notPending";
    return shell(
      <Stack spacing={2} sx={{ alignItems: "center" }}>
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          {detail.course.title}
        </Typography>
        <Typography variant="body1" color="text.secondary">
          {t(`teach.classroom.ownerTransfer.accept.${key}`)}
        </Typography>
        <ModernButton buttonVariant="secondary" onClick={() => router.push("/teach")}>
          {t("teach.classroom.ownerTransfer.accept.backToTeach")}
        </ModernButton>
      </Stack>,
    );
  }

  const blocked = detail.blockers.length > 0;

  return shell(
    <Stack spacing={2.5} sx={{ width: "100%", maxWidth: 560 }}>
      <Stack spacing={0.5} sx={{ textAlign: "center" }}>
        <Typography variant="caption" color="text.secondary">
          {t("teach.classroom.ownerTransfer.accept.heading")}
        </Typography>
        <Typography variant="h5" sx={{ fontWeight: 700 }}>
          {detail.course.title}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t("teach.classroom.ownerTransfer.accept.fromTeacher", { name: detail.fromName })}
          {" · "}
          {t("teach.classroom.ownerTransfer.accept.enrolled", { count: detail.enrollmentCount })}
        </Typography>
      </Stack>

      {detail.message ? (
        <Box sx={{ p: 2, borderRadius: 2, bgcolor: "action.hover" }}>
          <Typography variant="body2" sx={{ fontStyle: "italic" }}>
            {detail.message}
          </Typography>
        </Box>
      ) : null}

      <Typography variant="body2" color="text.secondary">
        {detail.keepAsCoTeacher
          ? t("teach.classroom.ownerTransfer.accept.keepAsCoTeacher")
          : t("teach.classroom.ownerTransfer.accept.leaveCourse")}
      </Typography>

      {blocked ? (
        <Typography variant="caption" sx={{ fontWeight: 700 }} color="error.main">
          {t("teach.classroom.ownerTransfer.blockersTitle")}
        </Typography>
      ) : null}
      {detail.blockers.map((b) => (
        <ModernAlert key={b.code} severity="error">
          {t(`teach.classroom.ownerTransfer.blockers.${b.code}`, codeParams(b))}
        </ModernAlert>
      ))}

      {detail.warnings.length > 0 ? (
        <Typography variant="caption" sx={{ fontWeight: 700 }} color="warning.main">
          {t("teach.classroom.ownerTransfer.warningsTitle")}
        </Typography>
      ) : null}
      {detail.warnings.map((w) => (
        <ModernAlert key={w.code} severity="warning">
          {t(`teach.classroom.ownerTransfer.warnings.${w.code}`, codeParams(w))}
        </ModernAlert>
      ))}

      {detail.effects.length > 0 ? (
        <Typography variant="caption" sx={{ fontWeight: 700 }} color="text.secondary">
          {t("teach.classroom.ownerTransfer.effectsTitle")}
        </Typography>
      ) : null}
      {detail.effects.map((code) => (
        <ModernAlert key={code} severity="info">
          {t(`teach.classroom.ownerTransfer.effects.${code}`)}
        </ModernAlert>
      ))}

      <FormControlLabel
        control={
          <Checkbox
            size="small"
            checked={acknowledged}
            onChange={(e) => setAcknowledged(e.target.checked)}
          />
        }
        label={
          <Typography variant="body2">
            {t("teach.classroom.ownerTransfer.accept.acknowledge")}
          </Typography>
        }
      />

      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        sx={{ justifyContent: "center", width: "100%" }}
      >
        <ModernButton
          buttonVariant="secondary"
          onClick={() => respond("decline")}
          disabled={busy}
          loading={busyAction === "decline"}
          sx={{ flex: 1, maxWidth: 180 }}
        >
          {t("teach.classroom.ownerTransfer.accept.declineCta")}
        </ModernButton>
        <ModernButton
          buttonVariant="primary"
          onClick={() => respond("accept")}
          disabled={busy || blocked || !acknowledged}
          loading={busyAction === "accept"}
        >
          {t("teach.classroom.ownerTransfer.accept.acceptCta")}
        </ModernButton>
      </Stack>
    </Stack>,
  );
}
