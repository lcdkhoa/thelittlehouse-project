"use client";

import {
  Box,
  Button,
  Collapse,
  IconButton,
  LinearProgress,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useMemo, useState } from "react";
import ModernLoadingOverlay from "@/components/ModernLoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernDialog from "@/components/ModernDialog";
import ModernTabs from "@/components/ModernTabs";
import ModernTextField from "@/components/ModernTextField";
import { ChevronIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";

type Status = "IN_PROGRESS" | "COMPLETED";

export interface LessonLite {
  id: string;
  title: string;
  moduleTitle: string;
}

export interface Learner {
  id: string;
  name: string;
  email: string;
  enrolledAt: string | null;
  completed: number;
  inProgress: number;
  lessons: Record<string, { status: Status; score: number | null }>;
}

// Body sent to the reset endpoint: omit userId to affect everyone, omit lessonId
// to reset the whole course.
type ResetPayload = { userId?: string; lessonId?: string };
type Confirm = { title: string; body: string; payload: ResetPayload } | null;

async function call(path: string, body: unknown) {
  return apiFetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export default function CourseProgressPanel({
  courseId,
  lessons,
  learners,
}: {
  courseId: string;
  lessons: LessonLite[];
  learners: Learner[];
}) {
  const router = useRouter();
  const snackbar = useSnackbar();
  const { t } = useTranslation();

  const [tab, setTab] = useState(0);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [lessonId, setLessonId] = useState(lessons[0]?.id ?? "");
  const [confirm, setConfirm] = useState<Confirm>(null);
  const { formError, formErrorProps, submit, reset } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("admin.requestFailed"), system: t("admin.requestFailed") },
  });

  const total = lessons.length;
  const resetUrl = `/api/admin/courses/${courseId}/reset-progress`;

  const run = async (payload: ResetPayload) => {
    setBusy(true);
    reset();
    try {
      const result = await submit<{ deleted: number }>(() => call(resetUrl, payload));
      if (result.ok) {
        snackbar.success(t("admin.progress.resetDone", { count: result.data.deleted }));
        setConfirm(null);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  // Learners with any progress on the lesson selected in the "by lesson" tab.
  const lessonLearners = useMemo(
    () => learners.filter((l) => l.lessons[lessonId]),
    [learners, lessonId],
  );

  const statusChip = (status: Status, score: number | null) =>
    status === "COMPLETED" ? (
      <ModernChip
        tone="success"
        label={
          score != null
            ? `${t("admin.progress.statusCompleted")} · ${score}%`
            : t("admin.progress.statusCompleted")
        }
      />
    ) : (
      <ModernChip tone="info" label={t("admin.progress.statusInProgress")} />
    );

  return (
    <Box>
      <ModernLoadingOverlay open={busy} />

      {formError ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={reset} {...formErrorProps}>
          {formError}
        </ModernAlert>
      ) : null}

      <Paper variant="outlined" sx={{ borderRadius: 2, overflow: "hidden" }}>
        <Box sx={{ p: 2, borderBottom: "1px solid", borderColor: "divider" }}>
          <ModernTabs
            value={tab}
            onChange={setTab}
            items={[
              {
                value: 0,
                label: t("admin.progress.tabLearners", { count: learners.length }),
              },
              { value: 1, label: t("admin.progress.tabLessons") },
            ]}
          />
        </Box>

        {/* ── Tab 1: by learner ─────────────────────────────────────────────── */}
        {tab === 0 ? (
          <Box sx={{ overflowX: "auto" }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell />
                  <TableCell>{t("admin.progress.colLearner")}</TableCell>
                  <TableCell sx={{ minWidth: 180 }}>{t("admin.progress.colProgress")}</TableCell>
                  <TableCell align="right" />
                </TableRow>
              </TableHead>
              <TableBody>
                {learners.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4}>
                      <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
                        {t("admin.progress.noLearners")}
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  learners.map((l) => {
                    const open = expanded === l.id;
                    const pct = total > 0 ? Math.round((l.completed / total) * 100) : 0;
                    return [
                      <TableRow key={l.id} hover>
                        <TableCell sx={{ width: 48 }}>
                          <IconButton size="small" onClick={() => setExpanded(open ? null : l.id)}>
                            <ChevronIcon
                              size={18}
                              sx={{ transform: open ? "rotate(180deg)" : "none" }}
                            />
                          </IconButton>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {l.name}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {l.email}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                            <LinearProgress
                              variant="determinate"
                              value={pct}
                              sx={{ flex: 1, height: 6, borderRadius: 3 }}
                            />
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              sx={{ minWidth: 56 }}
                            >
                              {l.completed}/{total}
                            </Typography>
                          </Stack>
                        </TableCell>
                        <TableCell align="right">
                          <Button
                            size="small"
                            color="error"
                            disabled={busy || (l.completed === 0 && l.inProgress === 0)}
                            onClick={() =>
                              setConfirm({
                                title: t("admin.progress.confirmCourseTitle"),
                                body: t("admin.progress.confirmCourseBody", { name: l.name }),
                                payload: { userId: l.id },
                              })
                            }
                          >
                            {t("admin.progress.resetCourse")}
                          </Button>
                        </TableCell>
                      </TableRow>,
                      <TableRow key={`${l.id}-detail`}>
                        <TableCell colSpan={4} sx={{ p: 0, border: 0 }}>
                          <Collapse in={open} unmountOnExit>
                            <Box sx={{ p: 2, bgcolor: "action.hover" }}>
                              {Object.keys(l.lessons).length === 0 ? (
                                <Typography variant="body2" color="text.secondary">
                                  {t("admin.progress.noProgress")}
                                </Typography>
                              ) : (
                                <Stack spacing={1}>
                                  {lessons
                                    .filter((les) => l.lessons[les.id])
                                    .map((les) => {
                                      const p = l.lessons[les.id];
                                      return (
                                        <Stack
                                          key={les.id}
                                          direction="row"
                                          sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}
                                        >
                                          <Box sx={{ flex: 1, minWidth: 200 }}>
                                            <Typography variant="body2">{les.title}</Typography>
                                            <Typography variant="caption" color="text.secondary">
                                              {les.moduleTitle}
                                            </Typography>
                                          </Box>
                                          {statusChip(p.status, p.score)}
                                          <Button
                                            size="small"
                                            color="error"
                                            disabled={busy}
                                            onClick={() =>
                                              setConfirm({
                                                title: t("admin.progress.confirmLessonTitle"),
                                                body: t("admin.progress.confirmLessonBody", {
                                                  name: l.name,
                                                  lesson: les.title,
                                                }),
                                                payload: { userId: l.id, lessonId: les.id },
                                              })
                                            }
                                          >
                                            {t("admin.progress.reset")}
                                          </Button>
                                        </Stack>
                                      );
                                    })}
                                </Stack>
                              )}
                            </Box>
                          </Collapse>
                        </TableCell>
                      </TableRow>,
                    ];
                  })
                )}
              </TableBody>
            </Table>
          </Box>
        ) : null}

        {/* ── Tab 2: by lesson ──────────────────────────────────────────────── */}
        {tab === 1 ? (
          <Box sx={{ p: 2.5 }}>
            {lessons.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                {t("admin.progress.noLessons")}
              </Typography>
            ) : (
              <Stack spacing={2}>
                <Stack direction="row" sx={{ gap: 1.5, alignItems: "flex-end", flexWrap: "wrap" }}>
                  <ModernTextField
                    select
                    label={t("admin.progress.selectLesson")}
                    value={lessonId}
                    onChange={(e) => setLessonId(e.target.value)}
                    sx={{ minWidth: 280, flex: 1 }}
                  >
                    {lessons.map((les) => (
                      <MenuItem key={les.id} value={les.id}>
                        {les.moduleTitle} — {les.title}
                      </MenuItem>
                    ))}
                  </ModernTextField>
                  <Button
                    color="error"
                    variant="outlined"
                    disabled={busy || lessonLearners.length === 0}
                    onClick={() => {
                      const les = lessons.find((x) => x.id === lessonId);
                      setConfirm({
                        title: t("admin.progress.confirmLessonAllTitle"),
                        body: t("admin.progress.confirmLessonAllBody", {
                          count: lessonLearners.length,
                          lesson: les?.title ?? "",
                        }),
                        payload: { lessonId },
                      });
                    }}
                  >
                    {t("admin.progress.resetLessonAll")}
                  </Button>
                </Stack>

                <Typography variant="body2" color="text.secondary">
                  {t("admin.progress.lessonLearnerCount", { count: lessonLearners.length })}
                </Typography>

                <Box
                  sx={{
                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: 2,
                    overflowX: "auto",
                  }}
                >
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>{t("admin.progress.colLearner")}</TableCell>
                        <TableCell>{t("admin.progress.colStatus")}</TableCell>
                        <TableCell align="right" />
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {lessonLearners.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={3}>
                            <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
                              {t("admin.progress.noProgress")}
                            </Typography>
                          </TableCell>
                        </TableRow>
                      ) : (
                        lessonLearners.map((l) => {
                          const p = l.lessons[lessonId];
                          return (
                            <TableRow key={l.id} hover>
                              <TableCell>
                                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                  {l.name}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  {l.email}
                                </Typography>
                              </TableCell>
                              <TableCell>{statusChip(p.status, p.score)}</TableCell>
                              <TableCell align="right">
                                <Button
                                  size="small"
                                  color="error"
                                  disabled={busy}
                                  onClick={() =>
                                    setConfirm({
                                      title: t("admin.progress.confirmLessonTitle"),
                                      body: t("admin.progress.confirmLessonBody", {
                                        name: l.name,
                                        lesson: lessons.find((x) => x.id === lessonId)?.title ?? "",
                                      }),
                                      payload: { userId: l.id, lessonId },
                                    })
                                  }
                                >
                                  {t("admin.progress.reset")}
                                </Button>
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </Box>
              </Stack>
            )}
          </Box>
        ) : null}
      </Paper>

      <ModernDialog
        open={confirm != null}
        onClose={() => setConfirm(null)}
        maxWidth="xs"
        title={confirm?.title ?? ""}
        footer={
          <>
            <ModernButton buttonVariant="ghost" onClick={() => setConfirm(null)} disabled={busy}>
              {t("common.cancel")}
            </ModernButton>
            {/* The only async button on this panel — the four table buttons above
                merely open this dialog, so they must NOT spin (D-347/D5). */}
            <Button
              variant="contained"
              color="error"
              disabled={busy}
              loading={busy}
              onClick={() => confirm && run(confirm.payload)}
            >
              {t("admin.progress.reset")}
            </Button>
          </>
        }
      >
        <Typography variant="body2">{confirm?.body}</Typography>
      </ModernDialog>
    </Box>
  );
}
