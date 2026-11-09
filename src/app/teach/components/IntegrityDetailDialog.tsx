"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Box, Divider, Stack, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { apiFetch } from "@/lib/api-fetch";
import type { RiskLevel } from "@/lib/quiz-proctor";
import type { GradebookCell } from "@/lib/gradebook";
import { serverErrorText } from "@/lib/resolve-field-error";
import { formatDate } from "@/utils/format";

const TONE: Record<RiskLevel, "success" | "warning" | "error"> = {
  low: "success",
  medium: "warning",
  high: "error",
};

/** One budget row: an exam attempt, or the question's lifetime when attemptKey is "". */
type AudioPlayEntry = {
  attemptKey: string;
  plays: number;
  exceeded: boolean;
  playedAt: string[];
};
type AudioPlayQuestion = {
  questionId: string;
  prompt: string;
  sortOrder: number;
  maxPlays: number;
  entries: AudioPlayEntry[];
};

/** "1p 20s" / "45s" — durations here are short, so minutes+seconds is enough. */
export function fmtDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}p ${s}s` : `${s}s`;
}

/**
 * Detail of one learner's attempt at one graded item: the proctoring report
 * (D-182) and/or their audio listening history (D-251).
 *
 * Despite the name it is no longer proctoring-only — a play budget works on every
 * course, while `integrity` exists only under `CourseProctorConfig`, so the dialog
 * must open for a listening report alone. The proctoring pieces (risk chip, away
 * counters, away timeline, disclaimer) stay conditional on an actual report.
 *
 * The disclaimer is not decoration: a teacher acting on it must know it is a
 * signal, not proof — a second device leaves no trace here at all.
 */
export default function IntegrityDetailDialog({
  open,
  onClose,
  studentName,
  quizTitle,
  cell,
  courseId,
  userId,
  lessonId,
}: {
  open: boolean;
  onClose: () => void;
  studentName: string;
  quizTitle: string;
  cell: GradebookCell | null;
  courseId?: string;
  userId?: string | null;
  lessonId?: string | null;
}) {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const snackbar = useSnackbar();
  const report = cell?.integrity ?? null;
  const hasListen = (cell?.audio?.limited ?? 0) > 0;
  // Đúng những lượt cảnh báo mà server đã dựng cho ô này — gửi lại nguyên danh sách.
  const pendingIds = cell?.integrityAttemptIds ?? [];

  const [listen, setListen] = useState<AudioPlayQuestion[] | null>(null);
  const [listenError, setListenError] = useState(false);
  const [reviewedAt, setReviewedAt] = useState<Date | null>(cell?.integrityReviewedAt ?? null);
  const [reviewPending, setReviewPending] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Lazy: the timeline is only fetched once the teacher actually opens a cell that
  // has a budgeted audio question — it is deliberately absent from the gradebook
  // payload (thousands of timestamps for the sake of one chip).
  useEffect(() => {
    if (!open || !hasListen || !courseId || !userId || !lessonId) return;
    let cancelled = false;
    setListen(null);
    setListenError(false);
    void (async () => {
      try {
        const res = await fetch(
          `/api/courses/${courseId}/audio-plays?userId=${encodeURIComponent(userId)}&lessonId=${encodeURIComponent(lessonId)}`,
        );
        const body = await res.json();
        if (cancelled) return;
        if (!res.ok || !body.success) setListenError(true);
        else setListen(body.data.questions as AudioPlayQuestion[]);
      } catch {
        if (!cancelled) setListenError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, hasListen, courseId, userId, lessonId]);

  // Re-sync when the dialog switches to another cell; router.refresh() brings the
  // server's stored value back through `cell`.
  useEffect(() => {
    setReviewedAt(cell?.integrityReviewedAt ?? null);
    setReviewError(null);
  }, [cell]);

  async function handleMarkReviewed() {
    if (!lessonId || pendingIds.length === 0) return;
    setReviewPending(true);
    setReviewError(null);
    try {
      const res = await apiFetch(`/api/lessons/${lessonId}/integrity-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attemptIds: pendingIds }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
        data?: { reviewed?: number };
      } | null;
      if (res.ok) {
        // reviewed === 0 ⇒ người khác đã duyệt trước; chỉ làm mới, không tự đóng dấu đã xem.
        if (json?.data?.reviewed !== 0) setReviewedAt(new Date());
        router.refresh();
      } else if (res.status === 403) {
        setReviewError(serverErrorText(t, json?.error, t("errors.forbidden")));
      } else {
        snackbar.error(t("errors.network"));
      }
    } catch {
      snackbar.error(t("errors.network"));
    } finally {
      setReviewPending(false);
    }
  }

  // Nothing to show at all — neither a proctoring report nor a listening budget.
  if (!report && !hasListen) return null;

  const times = Object.entries(cell?.questionTimes ?? {});
  const fmtTime = (iso: string) =>
    new Date(iso).toLocaleTimeString(locale === "vi" ? "vi-VN" : "en-US");

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      showClose
      maxWidth="sm"
      title={`${t("teach.gradebook.detailTitle")} — ${studentName}`}
    >
      <Stack spacing={2}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <Typography variant="body2" color="text.secondary">
            {quizTitle}
          </Typography>
          {report ? (
            <ModernChip
              tone={TONE[report.risk]}
              label={t(`teach.gradebook.integrity.${report.risk}`)}
            />
          ) : null}
        </Stack>

        {report && lessonId ? (
          reviewedAt ? (
            <Typography variant="caption" color="text.secondary">
              {t("teach.gradebook.integrity.reviewedAt", {
                time: formatDate(reviewedAt, locale, { withTime: true }),
              })}
            </Typography>
          ) : pendingIds.length > 0 ? (
            <Stack spacing={1} sx={{ alignItems: "flex-start" }}>
              <ModernButton
                buttonVariant="secondary"
                size="small"
                loading={reviewPending}
                onClick={() => void handleMarkReviewed()}
              >
                {pendingIds.length > 1
                  ? t("teach.gradebook.integrity.markReviewedCount", { count: pendingIds.length })
                  : t("teach.gradebook.integrity.markReviewed")}
              </ModernButton>
              {reviewError ? <ModernAlert severity="error">{reviewError}</ModernAlert> : null}
            </Stack>
          ) : null
        ) : null}

        {report ? (
          <>
            <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}>
              <ModernChip
                tone="neutral"
                label={t("teach.gradebook.integrity.away", {
                  count: report.awayCount,
                  duration: fmtDuration(report.awayTotalMs),
                })}
              />
              <ModernChip
                tone="neutral"
                label={t("teach.gradebook.integrity.pledges", { count: report.pledgeCount })}
              />
              <ModernChip
                tone="neutral"
                label={t("teach.gradebook.integrity.copies", { count: report.copyCount })}
              />
            </Stack>

            <Divider />

            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                {t("teach.gradebook.integrity.timeline")}
              </Typography>
              {report.awayEvents.length === 0 ? (
                <Typography variant="body2" color="text.disabled">
                  {t("teach.gradebook.integrity.noEvents")}
                </Typography>
              ) : (
                <Stack spacing={0.5}>
                  {report.awayEvents.map((e, i) => (
                    <Stack
                      key={`${e.at}-${i}`}
                      direction="row"
                      sx={{ justifyContent: "space-between", gap: 2 }}
                    >
                      <Typography variant="body2" color="text.secondary">
                        {fmtTime(e.at)}
                      </Typography>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {fmtDuration(e.ms)}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              )}
            </Box>
          </>
        ) : null}

        {times.length > 0 ? (
          <>
            <Divider />
            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                {t("teach.gradebook.integrity.perQuestion")}
              </Typography>
              <Stack spacing={0.5}>
                {times.map(([qid, ms], i) => (
                  <Stack key={qid} direction="row" sx={{ justifyContent: "space-between", gap: 2 }}>
                    <Typography variant="body2" color="text.secondary">
                      {t("teach.gradebook.integrity.question", { index: i + 1 })}
                    </Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {fmtDuration(ms)}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            </Box>
          </>
        ) : null}

        {hasListen ? (
          <>
            <Divider />
            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                {t("teach.gradebook.listen.title")}
              </Typography>
              {listenError ? (
                <Typography variant="body2" color="error.main">
                  {t("teach.gradebook.listen.loadError")}
                </Typography>
              ) : listen === null ? (
                <Typography variant="body2" color="text.disabled">
                  {t("teach.gradebook.listen.loading")}
                </Typography>
              ) : listen.length === 0 ? (
                <Typography variant="body2" color="text.disabled">
                  {t("teach.gradebook.listen.empty")}
                </Typography>
              ) : (
                <Stack spacing={1.5}>
                  {listen.map((q, i) => (
                    <Box key={q.questionId}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {t("teach.gradebook.listen.question", { index: i + 1 })}
                      </Typography>
                      {q.entries.length === 0 ? (
                        <Typography variant="caption" color="text.disabled">
                          {t("teach.gradebook.listen.empty")}
                        </Typography>
                      ) : (
                        q.entries.map((e) => (
                          <Box key={`${q.questionId}-${e.attemptKey}`} sx={{ mt: 0.5 }}>
                            <Stack
                              direction="row"
                              sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}
                            >
                              <Typography
                                variant="body2"
                                sx={{
                                  fontWeight: 700,
                                  color: e.exceeded ? "warning.main" : undefined,
                                }}
                              >
                                {t("teach.gradebook.listen.plays", {
                                  plays: e.plays,
                                  max: q.maxPlays,
                                })}
                              </Typography>
                              {/* An empty attemptKey means the counter spans the
                                  question's LIFETIME, not one sitting (D-250) —
                                  saying so stops a teacher misreading the number. */}
                              <Typography variant="caption" color="text.secondary">
                                {e.attemptKey
                                  ? t("teach.gradebook.listen.attemptScope")
                                  : t("teach.gradebook.listen.lifetimeScope")}
                              </Typography>
                            </Stack>
                            {e.playedAt.length === 0 ? (
                              <Typography variant="caption" color="text.disabled">
                                {t("teach.gradebook.listen.noTimeline")}
                              </Typography>
                            ) : (
                              <Typography variant="caption" color="text.secondary">
                                {e.playedAt.map(fmtTime).join(" · ")}
                              </Typography>
                            )}
                          </Box>
                        ))
                      )}
                    </Box>
                  ))}
                </Stack>
              )}
              {cell?.audio?.exceeded ? (
                <Typography variant="caption" color="warning.main" sx={{ display: "block", mt: 1 }}>
                  {t("teach.gradebook.listen.exceeded")}
                </Typography>
              ) : null}
            </Box>
          </>
        ) : null}

        {/* The disclaimer is about PROCTORING signals — it must not appear on a
            listen-only dialog, where nothing is being inferred about behaviour. */}
        {report ? (
          <ModernAlert severity="info">{t("teach.gradebook.integrity.disclaimer")}</ModernAlert>
        ) : null}
      </Stack>
    </ModernDialog>
  );
}
