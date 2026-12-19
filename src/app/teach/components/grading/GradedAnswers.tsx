"use client";

import { Box, Typography } from "@mui/material";
import { orphanAnswerIds, readAnswers, type AssignmentQuestion } from "@/lib/assignment-questions";
import AssignmentAnswerView from "@/app/courses/components/AssignmentAnswerView";
import ModernGroupCard from "@/components/ModernGroupCard";
import { useTranslation } from "@/contexts/LocaleContext";

export default function GradedAnswers({
  questions,
  content,
}: {
  questions: AssignmentQuestion[];
  content: unknown;
}) {
  const { t } = useTranslation();
  const { answers } = readAnswers(content);
  const orphans = orphanAnswerIds(questions, answers);

  return (
    <>
      {questions.map((q, i) => (
        <Box key={q.id} sx={{ mb: 2.5 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>
            {i + 1}. {q.prompt} ({q.maxPoints})
          </Typography>
          <AssignmentAnswerView
            value={answers[q.id]}
            question={q}
            emptyLabel={t("teach.grading.noText")}
          />
          {q.sample || q.explanation ? (
            <ModernGroupCard label={t("teach.grading.sampleForGrading")} sx={{ mt: 1 }}>
              <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                {[q.sample, q.explanation].filter(Boolean).join("\n\n")}
              </Typography>
            </ModernGroupCard>
          ) : null}
        </Box>
      ))}
      {orphans.map((id) => (
        <Box key={id} sx={{ mb: 2 }}>
          <Typography variant="caption" sx={{ fontWeight: 700, color: "warning.main" }}>
            {t("teach.grading.orphanAnswer")}
          </Typography>
          <AssignmentAnswerView value={answers[id]} emptyLabel={t("teach.grading.noText")} />
        </Box>
      ))}
    </>
  );
}
