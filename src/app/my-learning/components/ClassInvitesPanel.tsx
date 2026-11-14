"use client";

import { Box, Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";

type InviteRow = {
  id: string;
  classTitle: string | null;
  courseTitle: string;
  courseSlug: string;
  classStatus: string;
};

/**
 * Pending class invites for the signed-in learner. Lives on /my-learning so
 * PRIVATE-course invitees (who cannot open the overview) still have a path
 * to accept. On 403 CLASS_FULL: plain text only — never an upgrade CTA
 * (§5.3 — learner cannot change the teacher's plan). Plain `fetch` on purpose,
 * for the same reason — see the note in ClassInviteBanner.
 *
 * D-323: the reason comes from the CODE, not the status (every 403 used to read
 * "this class is full"). The hook holds ONE message, so `errorRowId` records
 * which invite it belongs to — a list must never paint a failure under a row
 * the learner did not touch. Safe because only one action runs at a time
 * (`pendingId`).
 */
export default function ClassInvitesPanel({ compact }: { compact?: boolean } = {}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [invites, setInvites] = useState<InviteRow[] | null>(null);
  const [pendingAction, setPendingAction] = useState<{
    id: string;
    action: "accept" | "decline";
  } | null>(null);
  const [fullById, setFullById] = useState<Record<string, boolean>>({});
  const [errorRowId, setErrorRowId] = useState<string | null>(null);
  const { formError, formErrorProps, applyError, reset } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    idPrefix: "class-invite",
    fallbacks: { form: t("courses.classInvite.failed"), system: t("courses.classInvite.failed") },
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/class-invites");
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.success === false) {
          if (!cancelled) setInvites([]);
          return;
        }
        if (!cancelled) setInvites((json.data as InviteRow[]) ?? []);
      } catch {
        if (!cancelled) setInvites([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Hooks above must run before any early return (Rules of Hooks).
  if (invites === null || invites.length === 0) return null;

  /** Point the single shared message at this row, then clear the old one. */
  const beginAction = (invite: InviteRow, action: "accept" | "decline") => {
    setPendingAction({ id: invite.id, action });
    setErrorRowId(invite.id);
    reset();
  };

  const accept = async (invite: InviteRow) => {
    beginAction(invite, "accept");
    setFullById((prev) => ({ ...prev, [invite.id]: false }));
    try {
      const res = await fetch(`/api/class-invites/${invite.id}/accept`, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success !== true) {
        // The one seat block with its own copy — no /pricing|/upgrade link.
        if (json?.error === "CLASS_FULL") setFullById((prev) => ({ ...prev, [invite.id]: true }));
        else applyError(json, res.status);
        return;
      }
      snackbar.success(t("courses.classInvite.accepted"));
      router.refresh();
    } catch {
      snackbar.error(t("errors.network"));
    } finally {
      setPendingAction(null);
    }
  };

  const decline = async (invite: InviteRow) => {
    beginAction(invite, "decline");
    try {
      const res = await fetch(`/api/class-invites/${invite.id}/decline`, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success !== true) {
        applyError(json, res.status);
        return;
      }
      setInvites((prev) => (prev ?? []).filter((r) => r.id !== invite.id));
      snackbar.success(t("courses.classInvite.declined"));
    } catch {
      snackbar.error(t("errors.network"));
    } finally {
      setPendingAction(null);
    }
  };

  const content = (
    <Stack spacing={compact ? 1.5 : 2}>
      {invites.map((invite) => (
        <ModernAlert key={invite.id} severity="info">
          <Stack spacing={1.25}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {t("courses.classInvite.title", {
                className: invite.classTitle ?? invite.id,
              })}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t("myLearning.classInvites.course", { course: invite.courseTitle })}
            </Typography>
            {fullById[invite.id] ? (
              <Typography variant="body2">{t("courses.classInvite.full")}</Typography>
            ) : (
              <>
                {formError && errorRowId === invite.id ? (
                  <Typography variant="body2" color="error" {...formErrorProps} role="alert">
                    {formError}
                  </Typography>
                ) : null}
                <Stack direction="row" spacing={1}>
                  <ModernButton
                    size="small"
                    disabled={pendingAction?.id === invite.id && pendingAction.action === "decline"}
                    loading={pendingAction?.id === invite.id && pendingAction.action === "accept"}
                    onClick={() => accept(invite)}
                  >
                    {t("courses.classInvite.accept")}
                  </ModernButton>
                  <ModernButton
                    size="small"
                    buttonVariant="ghost"
                    disabled={pendingAction?.id === invite.id && pendingAction.action === "accept"}
                    loading={pendingAction?.id === invite.id && pendingAction.action === "decline"}
                    onClick={() => decline(invite)}
                  >
                    {t("courses.classInvite.decline")}
                  </ModernButton>
                </Stack>
              </>
            )}
          </Stack>
        </ModernAlert>
      ))}
    </Stack>
  );

  if (compact) {
    return (
      <Box component="section" sx={{ mb: 3 }}>
        <Typography
          variant="subtitle1"
          component="h2"
          sx={{ fontWeight: 700, color: "text.primary", mb: 1.5 }}
        >
          {t("myLearning.classInvites.title")}
        </Typography>
        {content}
      </Box>
    );
  }

  return (
    <ModernPanel title={t("myLearning.classInvites.title")} sx={{ mb: 3 }}>
      {content}
    </ModernPanel>
  );
}
