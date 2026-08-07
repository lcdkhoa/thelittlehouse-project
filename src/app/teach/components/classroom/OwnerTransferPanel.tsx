"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, FormControlLabel, Radio, RadioGroup, Stack, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { apiClient } from "@/utils/api-client";

interface Coded {
  code: string;
  limit?: number;
  current?: number;
}
interface PendingRow {
  id: string;
  expiresAt: string;
  to: { email: string; name: string | null };
}
interface StatusPayload {
  pending: PendingRow | null;
  cooldown: { blocked: boolean; availableAt: string | null };
}
interface PreviewPayload {
  blockers: Coded[];
  warnings: Coded[];
  effects: string[];
}

const ERROR_CODES = [
  "NOT_TEACHER",
  "ALREADY_OWNER",
  "ACTIVE_TRANSFER_EXISTS",
  "TRANSFER_COOLDOWN",
  "TRANSFER_BLOCKED",
] as const;

/** Only pass placeholders the message actually has a value for. */
function codeParams(c: Coded): Record<string, number> {
  return {
    ...(c.limit != null ? { limit: c.limit } : {}),
    ...(c.current != null ? { current: c.current } : {}),
  };
}

/**
 * Owner-only panel to hand the course to another teacher (D-263). The recipient
 * must accept, so this only creates/cancels an invite — the ownership write
 * happens in the accept route.
 */
export default function OwnerTransferPanel({
  courseId,
  isOwner,
}: {
  courseId: string;
  isOwner: boolean;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();

  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [email, setEmail] = useState("");
  const [keepAsCoTeacher, setKeep] = useState(true);
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<PreviewPayload | null>(null);
  // Keyed by action (D-347/D5): the check and send buttons share this panel, and
  // the cancel button lives in the pending branch — one boolean would spin them
  // all at once.
  const [busyAction, setBusyAction] = useState<"preview" | "send" | "cancel" | null>(null);
  const busy = busyAction !== null;
  const [err, setErr] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    try {
      setStatus(await apiClient<StatusPayload>(`/api/courses/${courseId}/transfer`));
    } catch {
      setStatus({ pending: null, cooldown: { blocked: false, availableAt: null } });
    }
  }, [courseId]);

  useEffect(() => {
    if (isOwner) void load();
  }, [isOwner, load]);

  const messageFor = (e: unknown) => {
    const msg = e instanceof Error ? e.message : "";
    const code = ERROR_CODES.find((c) => msg.includes(c));
    return code
      ? t(`teach.classroom.ownerTransfer.errors.${code}`)
      : t("teach.common.requestFailed");
  };

  const runPreview = async () => {
    if (!email.trim()) return;
    setBusyAction("preview");
    setErr(null);
    try {
      setPreview(
        await apiClient<PreviewPayload>(`/api/courses/${courseId}/transfer/preview`, "POST", {
          email: email.trim(),
          keepAsCoTeacher,
        }),
      );
    } catch (e) {
      setPreview(null);
      setErr(messageFor(e));
    } finally {
      setBusyAction(null);
    }
  };

  const send = async () => {
    setBusyAction("send");
    setErr(null);
    try {
      await apiClient(`/api/courses/${courseId}/transfer`, "POST", {
        email: email.trim(),
        keepAsCoTeacher,
        ...(message.trim() ? { message: message.trim() } : {}),
      });
      setConfirming(false);
      setEmail("");
      setMessage("");
      setPreview(null);
      snackbar.success(t("teach.classroom.ownerTransfer.sent"));
      await load();
    } catch (e) {
      setConfirming(false);
      setErr(messageFor(e));
    } finally {
      setBusyAction(null);
    }
  };

  const cancel = async () => {
    setBusyAction("cancel");
    try {
      await apiClient(`/api/courses/${courseId}/transfer`, "DELETE");
      snackbar.success(t("teach.classroom.ownerTransfer.cancelled"));
      await load();
    } catch {
      snackbar.error(t("teach.common.requestFailed"));
    } finally {
      setBusyAction(null);
    }
  };

  if (!isOwner) {
    return (
      <Typography variant="body2" color="text.secondary">
        {t("teach.classroom.coTeachers.ownerOnly")}
      </Typography>
    );
  }

  const pending = status?.pending ?? null;
  const cooldown = status?.cooldown;
  const blocked = (preview?.blockers.length ?? 0) > 0;

  return (
    <Stack spacing={2}>
      <Typography variant="caption" color="text.secondary">
        {t("teach.classroom.ownerTransfer.help")}
      </Typography>

      {pending ? (
        <Stack spacing={1}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <ModernChip
              label={t("teach.classroom.coTeachers.status.PENDING")}
              tone="warning"
              size="small"
            />
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {t("teach.classroom.ownerTransfer.pendingTo", { email: pending.to.email })}
            </Typography>
          </Stack>
          <Typography variant="caption" color="text.secondary">
            {t("teach.classroom.ownerTransfer.expiresAt", {
              date: new Date(pending.expiresAt).toLocaleDateString(),
            })}
          </Typography>
          <ModernButton
            buttonVariant="secondary"
            onClick={cancel}
            loading={busyAction === "cancel"}
            sx={{ alignSelf: "flex-start" }}
          >
            {t("teach.classroom.ownerTransfer.cancel")}
          </ModernButton>
        </Stack>
      ) : (
        <Stack spacing={2}>
          {/* The cooldown is shown, never enforced client-side: handing the
           * course back to the previous owner is exempt (spec §6), and only the
           * server knows who that was. */}
          {cooldown?.blocked && cooldown.availableAt ? (
            <ModernAlert severity="warning">
              {t("teach.classroom.ownerTransfer.cooldown", {
                date: new Date(cooldown.availableAt).toLocaleDateString(),
              })}
            </ModernAlert>
          ) : null}

          <ModernTextField
            label={t("teach.classroom.ownerTransfer.emailLabel")}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setPreview(null);
            }}
            onBlur={runPreview}
            fullWidth
            size="small"
          />
          <RadioGroup
            value={keepAsCoTeacher ? "stay" : "leave"}
            onChange={(e) => {
              setKeep(e.target.value === "stay");
              setPreview(null);
            }}
          >
            <FormControlLabel
              value="stay"
              control={<Radio size="small" />}
              label={t("teach.classroom.ownerTransfer.stayAsCoTeacher")}
            />
            <FormControlLabel
              value="leave"
              control={<Radio size="small" />}
              label={t("teach.classroom.ownerTransfer.leaveCourse")}
            />
          </RadioGroup>
          <ModernTextField
            label={t("teach.classroom.ownerTransfer.messageLabel")}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            fullWidth
            size="small"
            multiline
            minRows={2}
          />

          <ModernButton
            buttonVariant="secondary"
            onClick={runPreview}
            disabled={busy || !email.trim()}
            loading={busyAction === "preview"}
            sx={{ alignSelf: "flex-start" }}
          >
            {t("teach.classroom.ownerTransfer.check")}
          </ModernButton>

          {preview ? (
            <Stack spacing={1}>
              {preview.blockers.length > 0 ? (
                <Typography variant="caption" sx={{ fontWeight: 700 }} color="error.main">
                  {t("teach.classroom.ownerTransfer.blockersTitle")}
                </Typography>
              ) : null}
              {preview.blockers.map((b) => (
                <ModernAlert key={b.code} severity="error">
                  {t(`teach.classroom.ownerTransfer.blockers.${b.code}`, codeParams(b))}
                </ModernAlert>
              ))}

              {preview.warnings.length > 0 ? (
                <Typography variant="caption" sx={{ fontWeight: 700 }} color="warning.main">
                  {t("teach.classroom.ownerTransfer.warningsTitle")}
                </Typography>
              ) : null}
              {preview.warnings.map((w) => (
                <ModernAlert key={w.code} severity="warning">
                  {t(`teach.classroom.ownerTransfer.warnings.${w.code}`, codeParams(w))}
                </ModernAlert>
              ))}

              {preview.effects.length > 0 ? (
                <Typography variant="caption" sx={{ fontWeight: 700 }} color="text.secondary">
                  {t("teach.classroom.ownerTransfer.effectsTitle")}
                </Typography>
              ) : null}
              {preview.effects.map((code) => (
                <ModernAlert key={code} severity="info">
                  {t(`teach.classroom.ownerTransfer.effects.${code}`)}
                </ModernAlert>
              ))}
            </Stack>
          ) : null}

          {err ? (
            <ModernAlert severity="error" onClose={() => setErr(null)}>
              {err}
            </ModernAlert>
          ) : null}

          <ModernButton
            buttonVariant="primary"
            onClick={() => setConfirming(true)}
            disabled={busy || !email.trim() || blocked || !preview}
            sx={{ alignSelf: "flex-start" }}
          >
            {t("teach.classroom.ownerTransfer.send")}
          </ModernButton>
        </Stack>
      )}

      <ModernDialog
        open={confirming}
        onClose={busy ? () => {} : () => setConfirming(false)}
        title={t("teach.classroom.ownerTransfer.confirmTitle")}
        footer={
          <>
            <Button onClick={() => setConfirming(false)} disabled={busy} color="inherit">
              {t("common.cancel")}
            </Button>
            <Button onClick={send} loading={busy} variant="contained" color="error">
              {t("teach.classroom.ownerTransfer.send")}
            </Button>
          </>
        }
      >
        <Typography variant="body2" color="text.secondary">
          {t("teach.classroom.ownerTransfer.confirmBody", { email: email.trim() })}
        </Typography>
      </ModernDialog>
    </Stack>
  );
}
