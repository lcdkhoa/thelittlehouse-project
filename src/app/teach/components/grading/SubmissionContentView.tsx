"use client";

import { Box, IconButton, Stack, Typography } from "@mui/material";
import { isEmptyDoc, renderDoc } from "@/components/BlockEditor/render/renderDoc";
import { DownloadIcon, PaperclipIcon } from "@/components/icons";
import ModernLoadingOverlay from "@/components/ModernLoadingOverlay";
import type { AssignmentQuestion } from "@/lib/assignment-questions";
import { useTranslation } from "@/contexts/LocaleContext";
import type { SubmissionDetail } from "./types";
import GradedAnswers from "./GradedAnswers";

export default function SubmissionContentView({
  detail,
  questions = null,
  loading = false,
}: {
  detail: SubmissionDetail | null;
  questions?: AssignmentQuestion[] | null;
  loading?: boolean;
}) {
  const { t } = useTranslation();

  if (loading) {
    return (
      <Box sx={{ position: "relative", minHeight: 200 }}>
        <ModernLoadingOverlay open label={t("teach.grading.loadingSubmission")} />
      </Box>
    );
  }

  if (!detail) {
    return (
      <Typography variant="body2" color="text.secondary">
        {t("teach.grading.noSubmissionSelected")}
      </Typography>
    );
  }

  const hasQuestions = !!questions?.length;

  return (
    <Box>
      {hasQuestions ? (
        <GradedAnswers questions={questions} content={detail.content} />
      ) : isEmptyDoc(detail.content) ? (
        <Typography variant="body2" color="text.secondary">
          {t("teach.grading.noText")}
        </Typography>
      ) : (
        <Box sx={{ mb: 2 }}>{renderDoc(detail.content)}</Box>
      )}

      {detail.attachments && detail.attachments.length > 0 ? (
        <Box sx={{ mt: 3 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
            {t("teach.grading.attachments")}
          </Typography>
          <Stack spacing={1}>
            {detail.attachments.map((att) => (
              <Box
                key={att.key}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  p: 1.25,
                  borderRadius: "var(--lh-radius-md)",
                  border: "1px solid",
                  borderColor: "divider",
                  backgroundColor: "background.paper",
                }}
              >
                <Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}>
                  <PaperclipIcon size={16} />
                  <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>
                    {att.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    ({(att.size / 1024).toFixed(1)} KB)
                  </Typography>
                </Stack>
                {att.url ? (
                  <IconButton
                    component="a"
                    href={att.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    size="small"
                    aria-label={t("teach.grading.download")}
                  >
                    <DownloadIcon size={16} />
                  </IconButton>
                ) : null}
              </Box>
            ))}
          </Stack>
        </Box>
      ) : null}
    </Box>
  );
}
