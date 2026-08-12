"use client";

import { useEffect, useId, useState } from "react";
import { Box, Button, Stack, Typography } from "@mui/material";
import { CheckIcon, LockIcon } from "@/components/icons";
import ModernDialog from "@/components/ModernDialog";
import { groupsForTypes } from "@/components/quiz/questionTypeGroups";
import { QUESTION_TYPE_META, QuestionTypeIcon } from "@/components/quiz/questionTypeMeta";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";

export type QuestionTypeDialogMode = "create" | "change";

export type QuestionTypeDialogProps = {
  open: boolean;
  onClose: () => void;
  mode: QuestionTypeDialogMode;
  allowedTypes: readonly string[];
  /** Pre-selected type when the dialog opens (current type, or last-used / default). */
  initialType: string;
  isLocked?: (type: string) => boolean;
  onLocked?: (type: string) => void;
  /** Fired only for unlocked types when the teacher confirms. */
  onConfirm: (type: string) => void;
};

/**
 * LessonDialog-style type chooser for quiz questions: behavior-grouped cards,
 * 3-column grid, md dialog. Create and change share one surface.
 */
export default function QuestionTypeDialog({
  open,
  onClose,
  mode,
  allowedTypes,
  initialType,
  isLocked,
  onLocked,
  onConfirm,
}: QuestionTypeDialogProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const groups = groupsForTypes(allowedTypes);
  const fallback =
    allowedTypes.find((k) => k === initialType) ?? allowedTypes[0] ?? "SINGLE_CHOICE";
  const [selected, setSelected] = useState(fallback);

  useEffect(() => {
    if (!open) return;
    const next = allowedTypes.find((k) => k === initialType) ?? allowedTypes[0] ?? "SINGLE_CHOICE";
    setSelected(next);
  }, [open, initialType, allowedTypes]);

  const selectedLocked = Boolean(isLocked?.(selected));

  const pick = (type: string) => {
    if (isLocked?.(type)) {
      onLocked?.(type);
      return;
    }
    setSelected(type);
  };

  const confirm = () => {
    if (selectedLocked || !allowedTypes.includes(selected)) return;
    onConfirm(selected);
    onClose();
  };

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      title={
        mode === "create"
          ? t("teach.quiz.typeDialog.createTitle")
          : t("teach.quiz.typeDialog.changeTitle")
      }
      footer={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button variant="contained" onClick={confirm} disabled={selectedLocked}>
            {mode === "create"
              ? t("teach.quiz.typeDialog.createSubmit")
              : t("teach.quiz.typeDialog.changeSubmit")}
          </Button>
        </>
      }
    >
      <Stack spacing={2.5} sx={{ mt: 1 }} aria-labelledby={titleId}>
        <Box>
          <Typography id={titleId} variant="subtitle2" sx={{ mb: 0.5 }}>
            {t("teach.quiz.typeDialog.chooseType")}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
            {mode === "create"
              ? t("teach.quiz.typeDialog.createHint")
              : t("teach.quiz.typeDialog.changeHint")}
          </Typography>
        </Box>

        <Stack spacing={2.5}>
          {groups.map((g) => (
            <Box key={g.id}>
              <Stack spacing={0.25} sx={{ mb: 1.25 }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    letterSpacing: "0.06em",
                    textTransform: "uppercase",
                    color: "secondary.dark",
                  }}
                >
                  {t(`teach.quiz.typeGroups.${g.id}.label`)}
                </Typography>
                <Typography variant="caption" color="text.disabled">
                  {t(`teach.quiz.typeGroups.${g.id}.hint`)}
                </Typography>
              </Stack>
              <Box
                role="radiogroup"
                aria-label={t(`teach.quiz.typeGroups.${g.id}.label`)}
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" },
                  gap: 1.25,
                }}
              >
                {g.typeKeys.map((type) => {
                  const active = selected === type;
                  const locked = Boolean(isLocked?.(type));
                  const palette = (QUESTION_TYPE_META[type] ?? QUESTION_TYPE_META.SINGLE_CHOICE)
                    .palette;
                  return (
                    <Box
                      key={type}
                      role="radio"
                      aria-checked={active}
                      aria-disabled={locked || undefined}
                      tabIndex={0}
                      onClick={() => pick(type)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          pick(type);
                        }
                      }}
                      sx={(theme) => {
                        const p = (theme.vars || theme).palette;
                        return {
                          display: "flex",
                          gap: 1.5,
                          alignItems: "flex-start",
                          p: 1.5,
                          cursor: "pointer",
                          opacity: locked ? 0.78 : 1,
                          borderRadius: `${tokens.radius.md}px`,
                          border: "1.5px solid",
                          borderColor: active ? `${palette}.main` : "divider",
                          bgcolor: active
                            ? `rgba(${p[palette].mainChannel} / 0.08)`
                            : "transparent",
                          boxShadow: active
                            ? `0 0 0 3px rgba(${p[palette].mainChannel} / 0.16)`
                            : "none",
                          transition: "border-color .14s, box-shadow .14s, background-color .14s",
                          "@media (hover: hover)": {
                            "&:hover": { borderColor: `${palette}.main` },
                          },
                          "&:focus-visible": {
                            outline: "2px solid",
                            outlineColor: `${palette}.main`,
                            outlineOffset: 2,
                          },
                        };
                      }}
                    >
                      <QuestionTypeIcon type={type} size={40} />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                          <Typography variant="subtitle2" sx={{ fontWeight: 650, minWidth: 0 }}>
                            {t(`teach.quiz.types.${type}`)}
                          </Typography>
                          {locked ? (
                            <LockIcon size={15} sx={{ color: "warning.main", flexShrink: 0 }} />
                          ) : null}
                          {active && !locked ? (
                            <CheckIcon size={18} sx={{ ml: "auto", color: `${palette}.main` }} />
                          ) : null}
                        </Stack>
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ display: "block", lineHeight: 1.45 }}
                        >
                          {t(`teach.quiz.typeDesc.${type}`)}
                        </Typography>
                      </Box>
                    </Box>
                  );
                })}
              </Box>
            </Box>
          ))}
        </Stack>
      </Stack>
    </ModernDialog>
  );
}
