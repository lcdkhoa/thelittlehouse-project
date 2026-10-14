"use client";

import { Box, ButtonBase, Stack, Typography } from "@mui/material";
import ModernButton from "@/components/ModernButton";
import { PlusIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { splitPrompt, type AssignmentQuestion } from "@/lib/assignment-questions";
import { tokens } from "@/styles/color";

const KIND_KEY: Record<AssignmentQuestion["inputKind"], string> = {
  SHORT: "teach.assignment.inputKindShort",
  LONG: "teach.assignment.inputKindLong",
  CHOICE: "teach.assignment.inputKindChoice",
};

/** Left rail of the question editor: one row per question, the selected one opens on the right. */
export default function AssignmentQuestionList({
  questions,
  selectedId,
  onSelect,
  onAdd,
  canAdd,
}: {
  questions: AssignmentQuestion[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  canAdd: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Stack component="nav" aria-label={t("teach.assignment.questionList")} sx={{ gap: 1 }}>
      {questions.map((q, i) => {
        const on = q.id === selectedId;
        const title = splitPrompt(q.prompt).title;
        return (
          <ButtonBase
            key={q.id}
            onClick={() => onSelect(q.id)}
            aria-current={on ? "true" : undefined}
            sx={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "flex-start",
              gap: 1.25,
              textAlign: "left",
              p: 1.5,
              borderRadius: `${tokens.radius.md}px`,
              border: 2,
              borderColor: on ? "primary.main" : "divider",
              bgcolor: on ? "primary.50" : "background.paper",
            }}
          >
            <Typography
              sx={{
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                color: on ? "primary.main" : "text.secondary",
              }}
            >
              {i + 1}
            </Typography>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography
                variant="body2"
                noWrap
                sx={{ fontWeight: 600, color: title ? "text.primary" : "text.disabled" }}
              >
                {title || t("teach.assignment.promptEmpty")}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t(KIND_KEY[q.inputKind])} ·{" "}
                {t("courses.assignment.facts.points", { count: q.maxPoints })}
              </Typography>
            </Box>
          </ButtonBase>
        );
      })}
      <ModernButton
        buttonVariant="ghost"
        size="small"
        startIcon={<PlusIcon size={18} />}
        disabled={!canAdd}
        onClick={onAdd}
      >
        {t("teach.assignment.addQuestion")}
      </ModernButton>
    </Stack>
  );
}
