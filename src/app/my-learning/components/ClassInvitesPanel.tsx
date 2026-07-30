"use client";

import { Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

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
 * (§5.3 — learner cannot change the teacher's plan).
 */
export default function ClassInvitesPanel() {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [invites, setInvites] = useState<InviteRow[] | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [fullById, setFullById] = useState<Record<string, boolean>>({});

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

  const accept = async (invite: InviteRow) => {
    setPendingId(invite.id);
    setFullById((prev) => ({ ...prev, [invite.id]: false }));
    try {
      const res = await fetch(`/api/class-invites/${invite.id}/accept`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (res.status === 403) {
        // CLASS_FULL — plain copy, NO /pricing|/upgrade link.
        setFullById((prev) => ({ ...prev, [invite.id]: true }));
        return;
      }
      if (!res.ok || json.success === false) {
        snackbar.error(t("courses.classInvite.failed"));
        return;
      }
      snackbar.success(t("courses.classInvite.accepted"));
      router.refresh();
    } catch {
      snackbar.error(t("courses.classInvite.failed"));
    } finally {
      setPendingId(null);
    }
  };

  const decline = async (invite: InviteRow) => {
    setPendingId(invite.id);
    try {
      const res = await fetch(`/api/class-invites/${invite.id}/decline`, { method: "POST" });
      if (!res.ok) {
        snackbar.error(t("courses.classInvite.failed"));
        return;
      }
      setInvites((prev) => (prev ?? []).filter((r) => r.id !== invite.id));
      snackbar.success(t("courses.classInvite.declined"));
    } catch {
      snackbar.error(t("courses.classInvite.failed"));
    } finally {
      setPendingId(null);
    }
  };

  return (
    <ModernPanel title={t("myLearning.classInvites.title")} sx={{ mb: 3 }}>
      <Stack spacing={2}>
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
                <Stack direction="row" spacing={1}>
                  <ModernButton
                    size="small"
                    disabled={pendingId === invite.id}
                    onClick={() => accept(invite)}
                  >
                    {t("courses.classInvite.accept")}
                  </ModernButton>
                  <ModernButton
                    size="small"
                    buttonVariant="ghost"
                    disabled={pendingId === invite.id}
                    onClick={() => decline(invite)}
                  >
                    {t("courses.classInvite.decline")}
                  </ModernButton>
                </Stack>
              )}
            </Stack>
          </ModernAlert>
        ))}
      </Stack>
    </ModernPanel>
  );
}
