"use client";

import { Box, Stack, Typography } from "@mui/material";
import MathText from "@/components/BlockEditor/render/MathText";
import { isEmptyDoc, renderDoc } from "@/components/BlockEditor/render/renderDoc";
import { CheckCircleIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { isChoiceAnswer, type AssignmentQuestion } from "@/lib/assignment-questions";

/**
 * One submitted assignment answer, read-only — shared by the learner's status
 * card and the teacher's grading drawer, which used to carry two near-copies
 * (D-420). The shape of the VALUE decides the rendering, not the question's
 * current kind: a teacher may change a question after students answered, and
 * their work must still show.
 */
export default function AssignmentAnswerView({
  value,
  question,
  emptyLabel,
}: {
  value: unknown;
  /** Looks up option text. Absent = the question was deleted (orphan answer). */
  question?: Pick<AssignmentQuestion, "choice"> | null;
  emptyLabel: string;
}) {
  const { t } = useTranslation();
  const empty = (
    <Typography variant="body2" color="text.secondary">
      {emptyLabel}
    </Typography>
  );

  if (isChoiceAnswer(value)) {
    const options = question?.choice?.options ?? [];
    const other = typeof value.other === "string" ? value.other.trim() : "";
    const text = typeof value.text === "string" && value.text.trim() ? value.text : "";
    if (!value.selected.length && !other && !text) return empty;
    return (
      <Stack spacing={0.75}>
        {value.selected.length ? (
          <Stack component="ul" spacing={0.5} sx={{ listStyle: "none", m: 0, p: 0 }}>
            {value.selected.map((id) => {
              const opt = options.find((o) => o.id === id);
              return (
                <Stack
                  key={id}
                  component="li"
                  direction="row"
                  sx={{ alignItems: "center", gap: 0.75 }}
                >
                  <CheckCircleIcon
                    size={16}
                    sx={{ flexShrink: 0, color: opt ? "primary.main" : "text.disabled" }}
                  />
                  <Typography
                    variant="body2"
                    sx={{ fontWeight: 600, color: opt ? "text.primary" : "text.secondary" }}
                  >
                    {opt ? <MathText text={opt.text} /> : t("courses.assignment.removedOption")}
                  </Typography>
                </Stack>
              );
            })}
          </Stack>
        ) : null}
        {other ? (
          <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
            {t("courses.assignment.otherPrefix")} {other}
          </Typography>
        ) : null}
        {text ? (
          <Box>
            {question?.choice?.explainLabel ? (
              <Typography variant="caption" sx={{ fontWeight: 700, display: "block" }}>
                {question.choice.explainLabel}
              </Typography>
            ) : null}
            <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
              {text}
            </Typography>
          </Box>
        ) : null}
      </Stack>
    );
  }
  if (typeof value === "string") {
    return value.trim() ? (
      <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
        {value}
      </Typography>
    ) : (
      empty
    );
  }
  if (value != null && !isEmptyDoc(value)) {
    return <Box sx={{ display: "flow-root" }}>{renderDoc(value)}</Box>;
  }
  return empty;
}
