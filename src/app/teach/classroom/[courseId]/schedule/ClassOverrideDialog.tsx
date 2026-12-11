"use client";

import { FormControlLabel, Radio, RadioGroup, Stack } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDateTimePicker from "@/components/ModernDateTimePicker";
import ModernDialog from "@/components/ModernDialog";
import ModernField from "@/components/ModernField";
import ModernTextField from "@/components/ModernTextField";
import { FEATURES } from "@/configs/features";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useOwnerFeature } from "@/contexts/OwnerEntitlementContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import type { ScheduleRowDto } from "./schedule-types";

type Mode = "inherit" | "set" | "none";

function initialMode(isSet: boolean, hasValue: boolean): Mode {
  if (!isSet) return "inherit";
  return hasValue ? "set" : "none";
}

const toDate = (v: string | null | undefined) => (v ? new Date(v) : null);

/**
 * Edit one item's schedule for one class: open/close window, due date (assignments)
 * and password — each independently "follow the course", "set" or "remove".
 */
export default function ClassOverrideDialog({
  open,
  onClose,
  classId,
  row,
}: {
  open: boolean;
  onClose: () => void;
  classId: string;
  row: ScheduleRowDto;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const { user } = useAuth();
  const canLock = useOwnerFeature(FEATURES.MODULE_ACCESS_LOCK) || user?.role === "admin";
  const o = row.override;

  const initialWindow = initialMode(!!o?.windowSet, !!(o?.availableFrom || o?.availableUntil));
  const initialPassword = initialMode(!!o?.passwordSet, !!o?.hasPassword);

  const [windowMode, setWindowMode] = useState<Mode>(initialWindow);
  const [from, setFrom] = useState(
    toDate(o?.windowSet ? o.availableFrom : row.course.availableFrom),
  );
  const [until, setUntil] = useState(
    toDate(o?.windowSet ? o.availableUntil : row.course.availableUntil),
  );
  const [dueMode, setDueMode] = useState<Mode>(initialMode(!!o?.dueSet, !!o?.dueAt));
  const [due, setDue] = useState(toDate(o?.dueSet ? o.dueAt : row.course.dueAt));
  const [passwordMode, setPasswordMode] = useState<Mode>(initialPassword);
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const {
    formError,
    formErrorProps,
    fieldProps,
    submit: submitForm,
    reset,
  } = useFormErrors({
    t,
    idPrefix: "class-override",
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("teach.class.requestFailed"), system: t("teach.class.requestFailed") },
  });

  // Turning a lock ON needs the owner's plan; keeping a value the class already has,
  // or removing one, never does — the server applies the same rule (resolveLockWrite).
  const setLocked = (initial: Mode) => !canLock && initial !== "set";

  const save = async () => {
    setPending(true);
    try {
      const body: Record<string, unknown> = {
        window:
          windowMode === "set"
            ? {
                mode: "set",
                availableFrom: from?.toISOString() ?? null,
                availableUntil: until?.toISOString() ?? null,
              }
            : { mode: windowMode },
      };
      if (row.isAssignment) {
        body.due =
          dueMode === "set"
            ? { mode: "set", dueAt: due?.toISOString() ?? null }
            : { mode: dueMode };
      }
      // The class password's plaintext is not known here, so an untouched one is not re-sent.
      if (passwordMode !== initialPassword || password.length > 0) {
        body.password = passwordMode === "set" ? { mode: "set", password } : { mode: passwordMode };
      }
      const result = await submitForm(() =>
        apiFetch(`/api/classes/${classId}/schedule/${row.scope}/${row.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
      if (result.ok) {
        snackbar.success(t("teach.class.schedule.saved"));
        onClose();
        router.refresh();
      }
    } finally {
      setPending(false);
    }
  };

  const modes = (lockGated: boolean, initial: Mode) => (
    <>
      <FormControlLabel
        value="inherit"
        control={<Radio size="small" />}
        label={t("teach.class.schedule.modeInherit")}
      />
      <FormControlLabel
        value="set"
        control={<Radio size="small" />}
        label={t("teach.class.schedule.modeSet")}
        disabled={lockGated && setLocked(initial)}
      />
      <FormControlLabel
        value="none"
        control={<Radio size="small" />}
        label={t("teach.class.schedule.modeNone")}
      />
    </>
  );

  return (
    <ModernDialog
      open={open}
      onClose={pending ? () => {} : onClose}
      title={t("teach.class.schedule.editTitle", { title: row.title })}
      maxWidth="sm"
      footer={
        <>
          <ModernButton buttonVariant="ghost" disabled={pending} onClick={onClose}>
            {t("common.cancel")}
          </ModernButton>
          <ModernButton loading={pending} loadingPosition="start" onClick={save}>
            {pending ? t("teach.class.schedule.saving") : t("teach.class.schedule.save")}
          </ModernButton>
        </>
      }
    >
      <Stack spacing={2.5}>
        {formError ? (
          <ModernAlert severity="error" onClose={reset} {...formErrorProps}>
            {formError}
          </ModernAlert>
        ) : null}
        {!canLock ? (
          <ModernAlert severity="info">{t("teach.class.schedule.lockedFeature")}</ModernAlert>
        ) : null}

        <ModernField id="class-override-window" label={t("teach.class.schedule.windowSection")}>
          <RadioGroup row value={windowMode} onChange={(_, v) => setWindowMode(v as Mode)}>
            {modes(true, initialWindow)}
          </RadioGroup>
          {windowMode === "set" ? (
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mt: 1 }}>
              <ModernDateTimePicker
                mode="datetime"
                label={t("teach.class.schedule.fieldFrom")}
                value={from}
                onChange={(v) => setFrom(v instanceof Date || v == null ? v : null)}
                disabled={pending}
                {...fieldProps("window.availableFrom")}
              />
              <ModernDateTimePicker
                mode="datetime"
                label={t("teach.class.schedule.fieldUntil")}
                value={until}
                onChange={(v) => setUntil(v instanceof Date || v == null ? v : null)}
                disabled={pending}
                {...fieldProps("window.availableUntil")}
              />
            </Stack>
          ) : null}
        </ModernField>

        {row.isAssignment ? (
          <ModernField id="class-override-due" label={t("teach.class.schedule.dueSection")}>
            <RadioGroup row value={dueMode} onChange={(_, v) => setDueMode(v as Mode)}>
              {modes(false, "set")}
            </RadioGroup>
            {dueMode === "set" ? (
              <ModernDateTimePicker
                mode="datetime"
                label={t("teach.class.schedule.fieldDue")}
                value={due}
                onChange={(v) => setDue(v instanceof Date || v == null ? v : null)}
                disabled={pending}
                {...fieldProps("due.dueAt")}
              />
            ) : null}
          </ModernField>
        ) : null}

        <ModernField id="class-override-password" label={t("teach.class.schedule.passwordSection")}>
          <RadioGroup row value={passwordMode} onChange={(_, v) => setPasswordMode(v as Mode)}>
            {modes(true, initialPassword)}
          </RadioGroup>
          {passwordMode === "set" ? (
            <ModernTextField
              kind="password"
              label={t("teach.class.schedule.fieldPassword")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              fullWidth
              size="small"
              disabled={pending}
              {...fieldProps(
                "password.password",
                initialPassword === "set" ? t("teach.class.schedule.passwordKeepHint") : undefined,
              )}
            />
          ) : null}
        </ModernField>
      </Stack>
    </ModernDialog>
  );
}
