"use client";

import { Stack, Typography } from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { UsersIcon } from "@/components/icons";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";

type InviteRow = {
  id: string;
  email: string;
  status: string;
  createdAt: string;
};

export default function PendingInvitesList({
  classId,
  embedded = false,
}: {
  classId: string | null;
  /** Trong dialog: bỏ vỏ ModernPanel. */
  embedded?: boolean;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [rows, setRows] = useState<InviteRow[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { formError, formErrorProps, submit, reset } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("teach.class.requestFailed"), system: t("teach.class.requestFailed") },
  });

  const load = useCallback(async () => {
    if (!classId) return;
    try {
      const res = await fetch(`/api/classes/${classId}/invites`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) {
        setRows([]);
        return;
      }
      setRows((json.data as InviteRow[]).filter((r) => r.status === "PENDING"));
    } catch {
      setRows([]);
    }
  }, [classId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (classId == null) return null;

  const revoke = async (id: string) => {
    setBusyId(id);
    try {
      const result = await submit(() => apiFetch(`/api/class-invites/${id}`, { method: "DELETE" }));
      if (result.ok) {
        snackbar.success(t("teach.class.inviteRevoked"));
        await load();
      }
    } finally {
      setBusyId(null);
    }
  };

  const body = (
    <>
      {formError ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={reset} {...formErrorProps}>
          {formError}
        </ModernAlert>
      ) : null}
      {rows == null ? (
        <Typography variant="body2" color="text.secondary">
          …
        </Typography>
      ) : rows.length === 0 ? (
        <ModernEmptyState
          icon={<UsersIcon size={32} />}
          description={t("teach.class.pendingInvitesEmpty")}
        />
      ) : (
        <Stack spacing={1}>
          {rows.map((r) => (
            <Stack
              key={r.id}
              direction="row"
              sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}
            >
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}>
                <Typography variant="body2" noWrap>
                  {r.email}
                </Typography>
                <ModernChip size="small" tone="warning" label={t("teach.class.invitePending")} />
              </Stack>
              <ModernButton
                size="small"
                buttonVariant="ghost"
                loading={busyId === r.id}
                onClick={() => revoke(r.id)}
              >
                {t("teach.class.inviteRevoke")}
              </ModernButton>
            </Stack>
          ))}
        </Stack>
      )}
    </>
  );

  return embedded ? (
    body
  ) : (
    <ModernPanel title={t("teach.class.pendingInvitesTitle")} sx={{ mb: 3 }}>
      {body}
    </ModernPanel>
  );
}
