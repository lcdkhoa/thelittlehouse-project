"use client";

import { useState } from "react";
import { useRouter } from "nextjs-toploader/app";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";

export interface AdminUserTarget {
  id: string;
  banned?: boolean;
  isSelf?: boolean;
}

function useSafeSnackbar() {
  try {
    return useSnackbar();
  } catch {
    return {
      show: () => {},
      success: () => {},
      error: () => {},
      info: () => {},
      warning: () => {},
    };
  }
}

async function call(path: string, method: string, body?: unknown) {
  return apiFetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

export function useAdminUserActions(user: AdminUserTarget) {
  const router = useRouter();
  const snackbar = useSafeSnackbar();
  const { t } = useTranslation();
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const {
    formError,
    submit,
    reset: resetError,
  } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("admin.requestFailed"), system: t("admin.requestFailed") },
  });

  const run = async (
    action: string,
    fn: () => Promise<Response>,
    successMsg?: string,
    onSuccess?: () => void,
  ): Promise<boolean> => {
    setBusyAction(action);
    resetError();
    try {
      const result = await submit(fn);
      if (result.ok) {
        onSuccess?.();
        if (successMsg) snackbar.success(successMsg);
        router.refresh();
        return true;
      }
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  const changeTier = (tier: string, months?: number) =>
    run(
      "tier",
      () =>
        call(`/api/admin/users/${user.id}/tier`, "PATCH", {
          tier,
          ...(tier === "free" || !months ? {} : { months }),
        }),
      t("admin.detail.tierSaved"),
    );

  const sendReset = () =>
    run(
      "sendReset",
      () => call(`/api/admin/users/${user.id}/reset-password`, "POST"),
      t("admin.actions.resetSent"),
    );

  const ban = (reason?: string) =>
    run(
      "ban",
      () =>
        call(`/api/admin/users/${user.id}/ban`, "POST", {
          reason: reason?.trim() || undefined,
        }),
      t("admin.actions.banned"),
    );

  const unban = () =>
    run(
      "unban",
      () => call(`/api/admin/users/${user.id}/ban`, "DELETE"),
      t("admin.actions.unbanned"),
    );

  const sendLoginWarning = (onSuccess?: () => void) =>
    run(
      "loginWarning",
      () => call(`/api/admin/users/${user.id}/login-warning`, "POST"),
      t("admin.detail.warningSent"),
      onSuccess,
    );

  const revokeAll = (onSuccess?: () => void) =>
    run(
      "revokeAll",
      () => call(`/api/admin/users/${user.id}/sessions/revoke-all`, "POST"),
      t("admin.detail.revokedAll"),
      onSuccess,
    );

  const setTempPassword = async (): Promise<{
    password: string;
    expiresAt: string | null;
  } | null> => {
    setBusyAction("setTempPassword");
    resetError();
    try {
      const result = await submit<{ password: string; expiresAt: string | null }>(() =>
        call(`/api/admin/users/${user.id}/set-password`, "POST"),
      );
      if (result.ok) {
        router.refresh();
        return result.data;
      }
      return null;
    } finally {
      setBusyAction(null);
    }
  };

  return {
    changeTier,
    sendReset,
    ban,
    unban,
    sendLoginWarning,
    revokeAll,
    setTempPassword,
    run,
    submit,
    busy: busyAction !== null,
    busyAction,
    setBusyAction,
    error: formError,
    resetError,
  };
}
