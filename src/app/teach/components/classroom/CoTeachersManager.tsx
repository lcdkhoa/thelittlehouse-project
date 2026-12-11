"use client";

import { useEffect, useState } from "react";
import {
  Avatar,
  Box,
  Button,
  CircularProgress,
  IconButton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernDialog from "@/components/ModernDialog";
import { LockIcon, UserPlusIcon, UserMinusIcon } from "@/components/icons";
import ModernTextField from "@/components/ModernTextField";
import { FEATURES } from "@/configs/features";
import { useLimit } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { apiClient } from "@/utils/api-client";

interface CoTeacher {
  userId: string;
  status: "PENDING" | "ACCEPTED" | "DECLINED";
  createdAt: string;
  user: { email: string; name: string | null; image: string | null };
}

/**
 * Co-teacher management panel (Phase 13b). Owner invites by email, lists
 * pending/accepted/declined members, and removes them. The invite count
 * (PENDING+ACCEPTED) is capped by `co_teachers_per_course` on the owner's tier.
 */
export default function CoTeachersManager({
  courseId,
  isOwner,
}: {
  courseId: string;
  isOwner: boolean;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const limit = useLimit(FEATURES.CO_TEACHERS_PER_COURSE);
  const canInvite = limit > 0;

  const [items, setItems] = useState<CoTeacher[] | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<{ userId: string; email: string } | null>(
    null,
  );
  const [removing, setRemoving] = useState(false);

  const load = async () => {
    try {
      setItems(await apiClient<CoTeacher[]>(`/api/courses/${courseId}/teachers`));
    } catch {
      setItems([]);
    }
  };
  useEffect(() => {
    if (isOwner) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, isOwner]);

  const invite = async () => {
    /* v8 ignore next -- defensive guard: invite() is only reachable via the
     * Invite button's onClick, and that button is disabled whenever
     * `!email.trim()` (see the `disabled` expr below), so this branch is
     * unreachable through the UI. */
    if (!email.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await apiClient(`/api/courses/${courseId}/teachers`, "POST", {
        email: email.trim(),
      });
      setEmail("");
      snackbar.success(t("teach.classroom.coTeachers.invited"));
      await load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("NOT_TEACHER")) {
        setErr(t("teach.classroom.coTeachers.notTeacher"));
      } else if (msg.includes("ALREADY_OWNER")) {
        setErr(t("teach.classroom.coTeachers.alreadyOwner"));
      } else if (msg.includes("ALREADY_CO_TEACHER")) {
        setErr(t("teach.classroom.coTeachers.alreadyCoTeacher"));
      } else if (msg.includes("FEATURE_LOCKED")) {
        setErr(msg);
      } else {
        setErr(msg || t("teach.common.requestFailed"));
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    /* v8 ignore next -- defensive guard: remove() is only wired to the
     * confirm-dialog's Remove button, which only exists in the DOM while the
     * dialog is open (`open={confirmTarget !== null}`, unmounted otherwise),
     * so this branch is unreachable through the UI. */
    if (!confirmTarget) return;
    setRemoving(true);
    try {
      await apiClient(`/api/courses/${courseId}/teachers/${confirmTarget.userId}`, "DELETE");
      snackbar.success(t("teach.classroom.coTeachers.remove"));
      setConfirmTarget(null);
      await load();
    } catch {
      snackbar.error(t("teach.common.requestFailed"));
    } finally {
      setRemoving(false);
    }
  };

  if (!isOwner) {
    return (
      <Typography variant="body2" color="text.secondary">
        {t("teach.classroom.coTeachers.ownerOnly")}
      </Typography>
    );
  }

  const statusColor = (s: CoTeacher["status"]) =>
    s === "ACCEPTED" ? "success" : s === "PENDING" ? "warning" : "neutral";

  return (
    <Stack spacing={2}>
      <Typography variant="caption" color="text.secondary">
        {t("teach.classroom.coTeachers.help")}
      </Typography>

      {/* Invite form */}
      <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
        <ModernTextField
          label={t("teach.classroom.coTeachers.emailLabel")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          fullWidth
          size="small"
          disabled={!canInvite}
        />
        <Tooltip title={canInvite ? "" : t("teach.classroom.coTeachers.help")}>
          <span>
            <ModernButton
              buttonVariant="primary"
              startIcon={canInvite ? <UserPlusIcon size={18} /> : <LockIcon size={18} />}
              onClick={invite}
              disabled={!email.trim() || !canInvite}
              loading={busy}
              sx={{ whiteSpace: "nowrap" }}
            >
              {t("teach.classroom.coTeachers.invite")}
            </ModernButton>
          </span>
        </Tooltip>
      </Stack>

      {err ? (
        <ModernAlert severity="error" onClose={() => setErr(null)}>
          {err}
        </ModernAlert>
      ) : null}

      {/* List */}
      <Box>
        <Stack spacing={1}>
          {items === null ? (
            <Typography variant="caption" color="text.secondary">
              {t("common.loading")}
            </Typography>
          ) : items.length === 0 ? (
            <Typography variant="caption" color="text.secondary">
              {t("teach.classroom.coTeachers.empty")}
            </Typography>
          ) : (
            items.map((ct) => (
              <Box
                key={ct.userId}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1.5,
                  p: 1.25,
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 2,
                }}
              >
                <Avatar
                  src={ct.user.image ?? undefined}
                  sx={{ width: 32, height: 32, fontSize: "var(--lh-text-md)" }}
                >
                  {(ct.user.name ?? ct.user.email).charAt(0).toUpperCase()}
                </Avatar>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                    {ct.user.name ?? ct.user.email}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" noWrap>
                    {ct.user.email}
                  </Typography>
                </Box>
                <ModernChip
                  label={t(`teach.classroom.coTeachers.status.${ct.status}`)}
                  tone={statusColor(ct.status)}
                  size="small"
                />
                <Tooltip title={t("teach.classroom.coTeachers.remove")}>
                  <IconButton
                    size="small"
                    color="error"
                    onClick={() => setConfirmTarget({ userId: ct.userId, email: ct.user.email })}
                  >
                    <UserMinusIcon size={18} />
                  </IconButton>
                </Tooltip>
              </Box>
            ))
          )}
        </Stack>
      </Box>

      <ModernDialog
        open={confirmTarget !== null}
        onClose={removing ? () => {} : () => setConfirmTarget(null)}
        title={t("teach.confirmDelete.title")}
        icon={<UserMinusIcon size={20} />}
        footer={
          <>
            <Button onClick={() => setConfirmTarget(null)} disabled={removing} color="inherit">
              {t("common.cancel")}
            </Button>
            <Button
              onClick={remove}
              disabled={removing}
              variant="contained"
              color="error"
              startIcon={removing ? <CircularProgress size={16} color="inherit" /> : undefined}
            >
              {t("teach.classroom.coTeachers.remove")}
            </Button>
          </>
        }
      >
        <Typography variant="body2" color="text.secondary">
          {confirmTarget
            ? t("teach.classroom.coTeachers.removeConfirm", { email: confirmTarget.email })
            : ""}
        </Typography>
      </ModernDialog>
    </Stack>
  );
}
