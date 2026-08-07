"use client";

import { Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";

type InviteRow = {
  id: string;
  courseId: string;
  classTitle: string;
};

/**
 * Pending class invite for THIS course. On 403 CLASS_FULL: plain text only —
 * never an upgrade CTA (§5.3 — learner cannot change the teacher's plan).
 *
 * D-323: the reason now comes from the CODE, not the status. Every 403 used to
 * print the class-full copy, so an invite addressed to another account, an
 * OPEN class, or a teacher account all read "this class is full" — three
 * different fixes behind one wrong sentence. CLASS_FULL keeps its own wording
 * (it is the only one where the learner can do nothing, so the buttons go
 * away); anything else states its reason and leaves the buttons for a retry.
 *
 * Deliberately plain `fetch`, NOT `apiFetch`: the only thing apiFetch adds is
 * raising the FEATURE_LOCKED upgrade modal on a 403, and that is precisely what
 * §5.3 forbids on a learner surface — the learner cannot change the teacher's
 * plan. (The seat check already returns a bare DomainError for a student rather
 * than a FeatureError, so this is belt-and-braces.)
 */
export default function ClassInviteBanner({ courseId }: { courseId: string }) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [invite, setInvite] = useState<InviteRow | null | undefined>(undefined);
  const [full, setFull] = useState(false);
  const [pendingAction, setPendingAction] = useState<"accept" | "decline" | null>(null);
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
          if (!cancelled) setInvite(null);
          return;
        }
        const rows = (json.data as InviteRow[]) ?? [];
        const match = rows.find((r) => r.courseId === courseId) ?? null;
        if (!cancelled) setInvite(match);
      } catch {
        if (!cancelled) setInvite(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  if (invite === undefined || invite === null) return null;

  const accept = async () => {
    setPendingAction("accept");
    setFull(false);
    reset();
    try {
      const res = await fetch(`/api/class-invites/${invite.id}/accept`, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success !== true) {
        // The one seat block with its own copy — no /pricing|/upgrade link, and
        // no retry button, because nothing the learner does frees a seat.
        if (json?.error === "CLASS_FULL") setFull(true);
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

  const decline = async () => {
    setPendingAction("decline");
    reset();
    try {
      const res = await fetch(`/api/class-invites/${invite.id}/decline`, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success !== true) {
        applyError(json, res.status);
        return;
      }
      setInvite(null);
      snackbar.success(t("courses.classInvite.declined"));
    } catch {
      snackbar.error(t("errors.network"));
    } finally {
      setPendingAction(null);
    }
  };

  return (
    <ModernAlert severity="info" sx={{ mb: 2 }}>
      <Stack spacing={1.25}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {t("courses.classInvite.title", { className: invite.classTitle })}
        </Typography>
        {full ? (
          <Typography variant="body2">{t("courses.classInvite.full")}</Typography>
        ) : (
          <>
            {formError ? (
              <Typography variant="body2" color="error" {...formErrorProps} role="alert">
                {formError}
              </Typography>
            ) : null}
            <Stack direction="row" spacing={1}>
              <ModernButton
                size="small"
                disabled={pendingAction === "decline"}
                loading={pendingAction === "accept"}
                onClick={accept}
              >
                {t("courses.classInvite.accept")}
              </ModernButton>
              <ModernButton
                size="small"
                buttonVariant="ghost"
                disabled={pendingAction === "accept"}
                loading={pendingAction === "decline"}
                onClick={decline}
              >
                {t("courses.classInvite.decline")}
              </ModernButton>
            </Stack>
          </>
        )}
      </Stack>
    </ModernAlert>
  );
}
