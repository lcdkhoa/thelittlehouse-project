"use client";

import { Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

type InviteRow = {
  id: string;
  courseId: string;
  classTitle: string;
};

/**
 * Pending class invite for THIS course. On 403 CLASS_FULL: plain text only —
 * never an upgrade CTA (§5.3 — learner cannot change the teacher's plan).
 */
export default function ClassInviteBanner({ courseId }: { courseId: string }) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [invite, setInvite] = useState<InviteRow | null | undefined>(undefined);
  const [full, setFull] = useState(false);
  const [pending, setPending] = useState(false);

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
    setPending(true);
    setFull(false);
    try {
      const res = await fetch(`/api/class-invites/${invite.id}/accept`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (res.status === 403) {
        // CLASS_FULL or any seat block — plain copy, NO /pricing|/upgrade link.
        setFull(true);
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
      setPending(false);
    }
  };

  const decline = async () => {
    setPending(true);
    try {
      const res = await fetch(`/api/class-invites/${invite.id}/decline`, { method: "POST" });
      if (!res.ok) {
        snackbar.error(t("courses.classInvite.failed"));
        return;
      }
      setInvite(null);
      snackbar.success(t("courses.classInvite.declined"));
    } catch {
      snackbar.error(t("courses.classInvite.failed"));
    } finally {
      setPending(false);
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
          <Stack direction="row" spacing={1}>
            <ModernButton size="small" disabled={pending} onClick={accept}>
              {t("courses.classInvite.accept")}
            </ModernButton>
            <ModernButton size="small" buttonVariant="ghost" disabled={pending} onClick={decline}>
              {t("courses.classInvite.decline")}
            </ModernButton>
          </Stack>
        )}
      </Stack>
    </ModernAlert>
  );
}
