"use client";

import { Box, CircularProgress, IconButton, Stack, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernButton from "@/components/ModernButton";
import ModernTextField from "@/components/ModernTextField";
import { CheckIcon, PencilIcon, PlusIcon, XIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { apiFetch } from "@/lib/api-fetch";
import { validateCodeFormat } from "@/lib/student-code";

/** Error keys a keystroke can clear by making the value valid again. */
const FORMAT_ERROR_KEYS = new Set([
  "teach.class.codes.errors.empty",
  "teach.class.codes.errors.tooLong",
  "teach.class.codes.errors.badChars",
]);

interface FieldError {
  key: string;
  params?: Record<string, string>;
}

interface ConflictBody {
  error?: string;
  details?: {
    conflicts?: {
      userId?: string;
      reason?: string;
      code?: string;
      current?: string | null;
      takenBy?: string;
    }[];
  };
}

/**
 * Mã HS cell of the class roster. Read-only text for viewers; the owner or an
 * admin flips it into an inline editor that PUTs one assignment at a time.
 * The whole cell swallows click and keydown: the roster row navigates to the
 * student page on click, and an inline editor must not trigger that.
 */
export default function StudentCodeCell({
  classId,
  userId,
  studentName,
  code,
  canEdit,
}: {
  classId: string;
  userId: string;
  studentName: string;
  code: string | null;
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(code ?? "");
  const [fieldError, setFieldError] = useState<FieldError | null>(null);
  const [pending, setPending] = useState(false);

  const startEdit = () => {
    setValue(code ?? "");
    setFieldError(null);
    setEditing(true);
  };

  const cancel = () => {
    setEditing(false);
    setFieldError(null);
    setValue(code ?? "");
  };

  const handleChange = (next: string) => {
    setValue(next);
    // Once the field is red every keystroke re-checks the format, so the error
    // clears the moment the value becomes valid again.
    if (fieldError && FORMAT_ERROR_KEYS.has(fieldError.key)) {
      const trimmed = next.trim();
      const formatError = trimmed === "" ? null : validateCodeFormat(trimmed);
      setFieldError(formatError ? { key: `teach.class.codes.errors.${formatError}` } : null);
    }
  };

  const save = async () => {
    if (pending) return;
    const trimmed = value.trim();
    const next = trimmed === "" ? null : trimmed;
    const nextNfc = next === null ? null : next.normalize("NFC");

    if (nextNfc !== null) {
      const formatError = validateCodeFormat(nextNfc);
      if (formatError) {
        setFieldError({ key: `teach.class.codes.errors.${formatError}` });
        return;
      }
    }

    // Same value ⇒ nothing to save, just close the editor.
    if (nextNfc === code) {
      setEditing(false);
      setFieldError(null);
      return;
    }

    setPending(true);
    try {
      const res = await apiFetch(`/api/classes/${classId}/student-codes`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignments: [{ userId, code: nextNfc, expected: code }] }),
      });
      const body = (await res.json().catch(() => null)) as ConflictBody | null;

      if (res.ok) {
        snackbar.success(
          next
            ? t("teach.class.codes.saved", { code: next, name: studentName })
            : t("teach.class.codes.removed", { name: studentName }),
        );
        setEditing(false);
        setFieldError(null);
        router.refresh();
        return;
      }

      if (res.status === 409) {
        const conflict = body?.details?.conflicts?.[0];
        if (!conflict || conflict.reason === "stale") {
          // Hiện mã em đang giữ trên server để lần lưu sau không ghi đè mù.
          const current = conflict?.current;
          if (typeof current === "string") {
            setFieldError({
              key: "teach.class.codes.errors.stale",
              params: { code: current },
            });
          } else if (current === null) {
            setFieldError({ key: "teach.class.codes.errors.staleRemoved" });
          } else {
            setFieldError({ key: "teach.class.codes.errors.staleUnknown" });
          }
          router.refresh();
          return;
        }
        setFieldError({
          key: `teach.class.codes.errors.${conflict.reason ?? "badCode"}`,
          params: { code: conflict.code ?? next ?? "", name: conflict.takenBy ?? "" },
        });
        return;
      }

      const errorKey = typeof body?.error === "string" ? body.error : null;
      const translated = errorKey ? t(errorKey) : null;
      snackbar.error(
        translated && translated !== errorKey
          ? translated
          : t("teach.class.codes.errors.saveFailed"),
      );
    } catch {
      snackbar.error(t("errors.network"));
    } finally {
      setPending(false);
    }
  };

  const helperText = fieldError
    ? t(fieldError.key, fieldError.params)
    : t("teach.class.codes.hint");

  return (
    <Box onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {!canEdit ? (
        code ? (
          <Typography variant="body2" sx={{ fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>
            {code}
          </Typography>
        ) : (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            —
          </Typography>
        )
      ) : editing ? (
        <Stack direction="row" sx={{ alignItems: "flex-start", gap: 0.5 }}>
          <ModernTextField
            size="small"
            id={`student-code-${userId}`}
            value={value}
            autoFocus
            error={!!fieldError}
            helperText={helperText}
            onChange={(e) => handleChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void save();
              } else if (e.key === "Escape") {
                e.preventDefault();
                cancel();
              }
            }}
            aria-label={t("teach.class.codes.inputAria", { name: studentName })}
            slotProps={{ htmlInput: { maxLength: 40 } }}
            sx={{ width: 160 }}
          />
          <IconButton
            size="small"
            aria-label={t("teach.class.codes.save")}
            disabled={pending}
            onClick={() => void save()}
          >
            {pending ? <CircularProgress size={16} /> : <CheckIcon size={18} />}
          </IconButton>
          <IconButton
            size="small"
            aria-label={t("common.cancel")}
            disabled={pending}
            onClick={cancel}
          >
            <XIcon size={16} />
          </IconButton>
        </Stack>
      ) : code ? (
        <ModernButton
          size="small"
          buttonVariant="ghost"
          endIcon={<PencilIcon size={14} />}
          aria-label={t("teach.class.codes.editAria", { name: studentName, code })}
          onClick={startEdit}
        >
          <Box component="span" sx={{ fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>
            {code}
          </Box>
        </ModernButton>
      ) : (
        <ModernButton
          size="small"
          buttonVariant="ghost"
          startIcon={<PlusIcon size={14} />}
          aria-label={t("teach.class.codes.addAria", { name: studentName })}
          onClick={startEdit}
          sx={{ border: "1px dashed", borderColor: "divider" }}
        >
          {t("teach.class.codes.add")}
        </ModernButton>
      )}
    </Box>
  );
}
