"use client";

import { Box, Chip, Stack, Typography } from "@mui/material";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernPanel from "@/components/ModernPanel";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

type Reject = {
  email: string;
  userId?: string;
  reason: "TEACHER_ACCOUNT" | "NOT_ENROLLED" | "IN_OTHER_CLASS";
  classTitle?: string | null;
};

type AdmitResult = {
  admitted: string[];
  skipped: string[];
  invited: string[];
  rejected: Reject[];
};

/**
 * Invite / admit by email chips.
 * D-253: commit draft text on blur AND before submit so mid-type submit does not drop input.
 */
export default function AdmitByEmailField({
  classId,
  embedded = false,
}: {
  classId: string | null;
  /** Trong dialog: bỏ vỏ ModernPanel. */
  embedded?: boolean;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [chips, setChips] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<AdmitResult | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  if (classId == null) return null;

  const commitDraft = () => {
    const raw = draftRef.current.trim().toLowerCase();
    if (!raw) return;
    const parts = raw
      .split(/[,;\s]+/)
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean);
    if (parts.length === 0) return;
    setChips((prev) => [...new Set([...prev, ...parts])]);
    setDraft("");
    draftRef.current = "";
  };

  const removeChip = (email: string) => {
    setChips((prev) => prev.filter((e) => e !== email));
  };

  const submit = async () => {
    // Collect emails synchronously BEFORE setState from commitDraft — React
    // state updates are async, so reading `chips` after setChips would drop
    // the just-typed draft (D-253 mid-submit path).
    const fromDraft = draftRef.current
      .split(/[,;\s]+/)
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean);
    const emails = [...new Set([...chips, ...fromDraft])];
    if (emails.length === 0) return;
    setDraft("");
    draftRef.current = "";
    setChips([]);

    setPending(true);
    setResult(null);
    try {
      const res = await fetch(`/api/classes/${classId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emails }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) {
        snackbar.error(t("teach.class.requestFailed"));
        return;
      }
      const data = json.data as AdmitResult;
      setResult(data);
      router.refresh();
    } catch {
      snackbar.error(t("teach.class.requestFailed"));
    } finally {
      setPending(false);
    }
  };

  const teachers = (result?.rejected ?? [])
    .filter((r) => r.reason === "TEACHER_ACCOUNT")
    .map((r) => r.email || t("teach.class.unknownAccount"));
  const notEnrolled = (result?.rejected ?? [])
    .filter((r) => r.reason === "NOT_ENROLLED")
    .map((r) => r.email || t("teach.class.unknownAccount"));
  const inOtherClass = (result?.rejected ?? [])
    .filter((r) => r.reason === "IN_OTHER_CLASS")
    .map((r) => `${r.email || t("teach.class.unknownAccount")} — ${r.classTitle ?? ""}`);

  const body = (
    <Stack spacing={1.5}>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
        {chips.map((email) => (
          <Chip key={email} label={email} onDelete={() => removeChip(email)} size="small" />
        ))}
      </Box>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
        <ModernTextField
          label={t("teach.class.admitByEmailPlaceholder")}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              commitDraft();
            }
          }}
          fullWidth
          size="small"
          disabled={pending}
        />
        <ModernButton
          size="small"
          disabled={chips.length === 0 && !draft.trim()}
          loading={pending}
          onClick={submit}
        >
          {t("teach.class.admitByEmailSubmit")}
        </ModernButton>
      </Stack>

      {result ? (
        <Stack spacing={1}>
          {result.admitted.length > 0 ? (
            <ModernAlert severity="success">
              {t("teach.class.resultAdmitted", { count: result.admitted.length })}
            </ModernAlert>
          ) : null}
          {result.skipped.length > 0 ? (
            <ModernAlert severity="info">
              {t("teach.class.resultSkipped", { count: result.skipped.length })}
            </ModernAlert>
          ) : null}
          {result.invited.length > 0 ? (
            <ModernAlert severity="info">
              {t("teach.class.resultInvited", { count: result.invited.length })}
            </ModernAlert>
          ) : null}
          {teachers.length > 0 ? (
            <ModernAlert severity="warning">
              {t("teach.class.resultTeacherAccount", { emails: teachers.join(", ") })}
            </ModernAlert>
          ) : null}
          {notEnrolled.length > 0 ? (
            <ModernAlert severity="warning">
              {t("teach.class.resultNotEnrolled", { emails: notEnrolled.join(", ") })}
            </ModernAlert>
          ) : null}
          {inOtherClass.length > 0 ? (
            <ModernAlert severity="warning">
              {t("teach.class.resultInOtherClass", { list: inOtherClass.join(", ") })}
            </ModernAlert>
          ) : null}
        </Stack>
      ) : null}

      <Typography variant="caption" color="text.secondary">
        {t("teach.class.admitByEmailHelp")}
      </Typography>
    </Stack>
  );

  return embedded ? (
    body
  ) : (
    <ModernPanel title={t("teach.class.admitByEmailTitle")} sx={{ mb: 3 }}>
      {body}
    </ModernPanel>
  );
}
