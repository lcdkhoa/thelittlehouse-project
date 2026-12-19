"use client";

import {
  Box,
  CircularProgress,
  Divider,
  IconButton,
  LinearProgress,
  Link as MuiLink,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import { format } from "date-fns";
import { useCallback, useEffect, useState } from "react";
import ModernGroupCard from "@/components/ModernGroupCard";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernDropzone from "@/components/ModernDropzone";
import ModernField from "@/components/ModernField";
import ModernTextField from "@/components/ModernTextField";
import {
  CheckCircleIcon,
  DownloadIcon,
  PaperclipIcon,
  RestoreIcon,
  TrashIcon,
} from "@/components/icons";
import { isEmptyDoc, renderDoc } from "@/components/BlockEditor/render/renderDoc";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import {
  answerHasContent,
  answerKeyUnderQuestions,
  editableAnswers,
  questionHasAnswerKey,
  splitPrompt,
  type PublicAssignmentQuestion,
} from "@/lib/assignment-questions";
import { serverErrorMessage } from "@/lib/resolve-field-error";
import AssignmentAnswerKey from "./AssignmentAnswerKey";
import AssignmentAnswerView from "./AssignmentAnswerView";
import AssignmentFacts, { assignmentStatusKind } from "./AssignmentFacts";
import AssignmentQuestionField from "./AssignmentQuestionField";
import SubmissionEditor from "./SubmissionEditor";
import { useAssignmentAnswerKey, type AnswerKeyMap } from "@/hooks/useAssignmentAnswerKey";

interface Attachment {
  key: string;
  name: string;
  size: number;
  mime: string;
  url?: string | null;
}
interface AssignmentConfig {
  maxPoints: number;
  dueAt: string | null;
  allowLate: boolean;
  askRevisionReason?: boolean;
  submissionTypes: ("TEXT" | "FILE")[];
  maxFileSizeMB: number;
  maxFiles: number;
  rubric: { criteria: { title: string; maxPoints: number }[] } | null;
  /** Writing questions, answer key already stripped server-side (D-256). */
  questions: PublicAssignmentQuestion[] | null;
}
interface Submission {
  status: "SUBMITTED" | "GRADED" | "RETURNED";
  grade: number | null;
  feedback: string | null;
  rubricScores: { title: string; score: number; questionId?: string }[] | null;
  /** Legacy single free-form body. null on a multi-question submission. */
  content: unknown;
  /** Per-question answers keyed by question id (D-256). */
  answers?: Record<string, unknown>;
  /** Ids of answers whose question the teacher deleted — still shown, never dropped. */
  orphanAnswers?: string[];
  attachments: Attachment[] | null;
  submittedAt: string;
}

/**
 * ASSIGNMENT player surface: shows the submission status/grade card and, when
 * the student may (re)submit, the text editor + file uploader. Submitting marks
 * the lesson complete server-side (SUBMIT_ASSIGNMENT). See Phase 11 / D-135.
 *
 * D-323 — 3-tier errors replace the `serverErrorMessage` stopgap. Two things
 * the server cannot express are validated here, on submit, so they land as
 * tier-1 (§7.1):
 *   • "nothing submitted" belongs to the WORK AREA, not to any one question —
 *     the server rule is "at least one answer OR one file", so reddening every
 *     question would be a lie;
 *   • the file cap, which `handleFiles` used to enforce by silently `break`ing
 *     out of the loop — the learner picked five files, three appeared, and
 *     nothing said why.
 * The GET failure keeps its own `loadError` state: it is a page-level outcome
 * that decides whether the form exists at all, not a form-submission error.
 */
export default function AssignmentSubmit({
  lessonId,
  isAuthenticated,
  preview,
  simulate = false,
}: {
  lessonId: string;
  isAuthenticated: boolean;
  preview: boolean;
  /** Mô phỏng học sinh chặt (D-349) — form mở ra, "nộp thử" không gọi mạng. */
  simulate?: boolean;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<"teacher" | "student" | null>(null);
  const [assignment, setAssignment] = useState<AssignmentConfig | null>(null);
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [revisionReason, setRevisionReason] = useState<string>("");
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState<unknown>(null);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  /** Free learner (no MANAGED class): the teacher's queue never shows this work. */
  const [selfCheckOnly, setSelfCheckOnly] = useState(false);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  /** GET-failure only — see the component note. */
  const [loadError, setLoadError] = useState<string | null>(null);
  const {
    fieldProps,
    formError,
    formErrorProps,
    submit,
    clearField,
    setFieldError,
    reset,
    applyError,
  } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    idPrefix: "assignment",
    fallbacks: {
      form: t("courses.assignment.submitError"),
      system: t("courses.assignment.submitError"),
    },
  });

  // Deadline state, computed BEFORE the early returns below because the answer-key
  // hook needs `closed` (a hook cannot follow a conditional return).
  const now = new Date();
  const due = assignment?.dueAt ? new Date(assignment.dueAt) : null;
  const overdue = due ? now > due : false;
  const closed = overdue && !assignment?.allowLate;

  // Reference answers under each question (D-427): only once the learner can no
  // longer change the work, so the key never feeds a resubmission. Only asks when
  // some question HAS a key. The hints route still decides what unlocks.
  const hasAnswerKeys = (assignment?.questions ?? []).some(questionHasAnswerKey);
  const answerKeyShown = answerKeyUnderQuestions({
    graded: submission?.status === "GRADED",
    closed,
    selfCheckOnly,
  });
  const answerKeyEnabled = !!submission && !editing && hasAnswerKeys && answerKeyShown;
  /** A key exists but is held back until grading — say so, or it looks forgotten. */
  const answerKeyPending = !!submission && !editing && hasAnswerKeys && !answerKeyShown;
  const answerKeys = useAssignmentAnswerKey(
    lessonId,
    answerKeyEnabled,
    submission?.submittedAt ?? null,
  );

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/lessons/${lessonId}/submissions`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "");
      setRole(json.data.role);
      setAssignment(json.data.assignment ?? null);
      const sub: Submission | null = json.data.submission ?? null;
      setSubmission(sub);
      setSelfCheckOnly(json.data.selfCheckOnly === true);
      if (!sub) {
        setEditing(true);
      } else {
        setContent(sub.content ?? null);
        // Only what the current fields can show — a question whose kind the
        // teacher changed must not re-post a hidden old answer (D-422).
        setAnswers(editableAnswers(json.data.assignment?.questions, sub.answers));
        setFiles(sub.attachments ?? []);
        setEditing(false);
      }
    } catch {
      setLoadError(t("courses.assignment.submitError"));
    } finally {
      setLoading(false);
    }
  }, [lessonId, t]);

  // Preview used to skip the fetch entirely and render a one-line stub, so an
  // author could never see the questions/deadline/limits they had just written
  // (D-276). It now loads like any other view and renders the real surface
  // read-only — same fix D-227 made for quizzes.
  useEffect(() => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    void load();
  }, [isAuthenticated, load]);

  if (!isAuthenticated) {
    return (
      <ModernAlert severity="info" sx={{ mt: 2 }}>
        {t("courses.assignment.signInToSubmit")}
      </ModernAlert>
    );
  }
  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }
  if (!assignment) {
    // Never render nothing here. Either the load failed, or the lesson has no
    // Assignment row at all — a teacher who never opened the config panel. That
    // second case used to `return null`, so the student saw the instructions and
    // then blank space, and the teacher had no idea a step was missing (D-255).
    if (loadError) {
      return (
        <ModernAlert severity="error" sx={{ mt: 2 }}>
          {loadError}
        </ModernAlert>
      );
    }
    return (
      <ModernAlert severity={role === "teacher" ? "warning" : "info"} sx={{ mt: 2 }}>
        {role === "teacher"
          ? t("courses.assignment.notConfiguredTeacher")
          : t("courses.assignment.notConfigured")}
      </ModernAlert>
    );
  }
  // Read-only: the author inspecting their own assignment — either through
  // "Xem trước" (`preview`) or just opening their own course player
  // (`role === "teacher"`). They see exactly the student's surface, with every
  // input inert and no submit button. `preview` is kept in the condition rather
  // than trusting `role` alone so a preview can never post a real submission.
  // Mở form KHI VÀ CHỈ KHI đang mô phỏng chặt (D-349): tác giả phải đi hết được
  // luồng nộp bài của chính mình. `preview` cố ý VẪN nằm trong biểu thức thay vì
  // chỉ tin `role` — một lượt xem thử LỎNG không bao giờ được POST bài nộp thật.
  const readOnly = (preview && !simulate) || (role === "teacher" && !simulate);

  const allowsText = assignment.submissionTypes.includes("TEXT");
  const allowsFile = assignment.submissionTypes.includes("FILE");
  const questions = assignment.questions ?? [];
  const hasQuestions = questions.length > 0;
  const graded = submission?.status === "GRADED";
  const canEdit = !graded && !closed;

  const answeredCount = questions.filter((q) => answerHasContent(answers[q.id])).length;

  /**
   * Mirrors the server's rule exactly — at least one answer OR one file — by
   * calling the same `answerHasContent` it uses. Re-implementing "is this
   * empty" here would drift from the route the moment either side changed.
   */
  const hasWork =
    (allowsText &&
      (hasQuestions
        ? questions.some((q) => answerHasContent(answers[q.id]))
        : answerHasContent(content))) ||
    (allowsFile && files.length > 0);

  const handleFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    // Mô phỏng (D-349) không bao giờ tải tệp lên server: lời hứa "không lưu gì".
    if (simulate) {
      const room = Math.max(assignment.maxFiles - files.length, 0);
      setFiles((f) => [
        ...f,
        ...Array.from(list)
          .slice(0, room)
          .map((file) => ({
            key: `sim-${file.name}`,
            name: file.name,
            size: file.size,
            mime: file.type,
            url: null,
          })),
      ]);
      return;
    }
    setUploading(true);
    clearField("attachments");
    try {
      const room = assignment.maxFiles - files.length;
      // Over the cap used to be a silent `break` mid-loop: some files uploaded,
      // the rest vanished with no explanation (D-323).
      if (list.length > room) {
        setFieldError("attachments", "errors.field.tooManyFiles");
      }
      const added: Attachment[] = [];
      for (const file of Array.from(list).slice(0, Math.max(room, 0))) {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch(`/api/lessons/${lessonId}/submissions/upload`, {
          method: "POST",
          body: fd,
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || json?.success !== true) {
          applyError(json, res.status, {
            form: t("courses.assignment.uploadError"),
            system: t("courses.assignment.uploadError"),
          });
          return;
        }
        added.push(json.data);
      }
      setFiles((f) => [...f, ...added]);
    } catch (e) {
      snackbar.error(serverErrorMessage(t, e, t("courses.assignment.uploadError")));
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    // Validate on submit and point at the offending area — never disable the
    // button to "prevent" this, which hides WHICH part is wrong (§7.1).
    if (!hasWork) {
      setFieldError("work", "errors.field.assignmentEmpty");
      // Ask the hook for the id rather than rebuilding "assignment-work" by
      // hand — a changed idPrefix would otherwise scroll to nothing, silently.
      const target = document.getElementById(fieldProps("work").id);
      // jsdom (and some wrappers) have no scrollIntoView.
      if (typeof target?.scrollIntoView === "function") {
        target.scrollIntoView({ block: "center" });
      }
      return;
    }
    // Nộp thử (D-349): dựng trạng thái "đã nộp" từ state cục bộ, KHÔNG một request nào.
    if (simulate) {
      setSubmission({
        status: "SUBMITTED",
        grade: null,
        feedback: null,
        rubricScores: null,
        content: allowsText && !hasQuestions ? content : null,
        answers: allowsText && hasQuestions ? answers : undefined,
        attachments: allowsFile ? files : null,
        submittedAt: new Date().toISOString(),
      });
      setEditing(false);
      return;
    }
    setBusy(true);
    reset();
    const result = await submit(() =>
      fetch(`/api/lessons/${lessonId}/submissions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // A multi-question assignment posts `answers`; the legacy single box
          // still posts `content`. Sending both would be ambiguous server-side.
          content: allowsText && !hasQuestions ? content : undefined,
          answers: allowsText && hasQuestions ? answers : undefined,
          attachments: allowsFile ? files : [],
          ...(assignment.askRevisionReason && submission != null && revisionReason
            ? { revisionReason: revisionReason.slice(0, 2000) }
            : {}),
        }),
      }),
    );
    setBusy(false);
    if (result.ok) {
      setRevisionReason("");
      await load();
    }
  };

  return (
    <Box sx={{ mt: 3 }}>
      {readOnly ? (
        <ModernAlert severity="info" sx={{ mb: 2 }}>
          {t("courses.assignment.previewNote")}
        </ModernAlert>
      ) : null}

      <AssignmentFacts
        maxPoints={assignment.maxPoints}
        due={due}
        questionCount={questions.length}
        status={assignmentStatusKind({
          submissionStatus: submission?.status ?? null,
          overdue,
          closed,
        })}
      />

      {formError ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={reset} {...formErrorProps}>
          {formError}
        </ModernAlert>
      ) : null}

      {closed && !submission ? (
        <ModernAlert severity="warning">{t("courses.assignment.lateClosed")}</ModernAlert>
      ) : null}

      {/* Graded / returned / submitted status card */}
      {submission && !editing ? (
        <StatusCard
          submission={submission}
          assignment={assignment}
          canEdit={canEdit}
          selfCheckOnly={selfCheckOnly}
          onEdit={() => setEditing(true)}
          answerKeys={answerKeys}
          answerKeyPending={answerKeyPending}
          t={t}
        />
      ) : null}

      {/* Submission form. A read-only viewer gets it whenever there's no
          submission of their own on show — including past the deadline, where
          `closed` hides it from a student: an author must still be able to
          inspect their own questions after the due date. Guarding on
          `!submission` keeps an admin who somehow *does* have a submission here
          from seeing the status card and a blank locked form stacked together. */}
      {(readOnly ? !submission : editing && (canEdit || !submission) && !closed) ? (
        <Stack sx={{ gap: 2 }}>
          {/* One tier-1 target for the whole work area: the server's rule is
              "one answer OR one file", so no single question owns the error. */}
          <ModernField {...fieldProps("work")}>
            {allowsText && hasQuestions ? (
              questions.map((q, i) => (
                // Its own tier-1 target: the server names the refused answer's
                // question (`answers.<id>`, D-424).
                <ModernField key={q.id} {...fieldProps(`answers.${q.id}`)}>
                  <AssignmentQuestionField
                    question={q}
                    index={i}
                    value={answers[q.id]}
                    onChange={(v) => {
                      setAnswers((a) => ({ ...a, [q.id]: v }));
                      clearField("work");
                      clearField(`answers.${q.id}`);
                    }}
                    disabled={readOnly}
                  />
                </ModernField>
              ))
            ) : allowsText ? (
              <SubmissionEditor
                initialContent={content}
                onChange={(v) => {
                  setContent(v);
                  clearField("work");
                }}
                disabled={readOnly}
              />
            ) : null}
          </ModernField>

          {allowsFile ? (
            <ModernField {...fieldProps("attachments")}>
              <ModernDropzone
                onFiles={(list) => {
                  clearField("work");
                  void handleFiles(list);
                }}
                busy={uploading}
                disabled={readOnly || uploading || files.length >= assignment.maxFiles}
                label={
                  uploading ? t("courses.assignment.uploading") : t("courses.assignment.addFiles")
                }
                hint={t("courses.assignment.fileHint", {
                  count: assignment.maxFiles,
                  size: assignment.maxFileSizeMB,
                })}
              />
              <FileList
                files={files}
                onRemove={(i) => setFiles((f) => f.filter((_, idx) => idx !== i))}
                t={t}
              />
            </ModernField>
          ) : null}

          {assignment.askRevisionReason && submission != null ? (
            <ModernTextField
              id="assignment-revision-reason"
              slotProps={{ htmlInput: { maxLength: 2000 } }}
              label={t("courses.assignment.revisionReasonLabel")}
              labelPlacement="above"
              multiline
              minRows={3}
              maxRows={6}
              fullWidth
              value={revisionReason}
              onChange={(e) => {
                setRevisionReason(e.target.value);
                clearField("revisionReason");
              }}
              disabled={readOnly}
              error={fieldProps("revisionReason").error}
              helperText={
                fieldProps("revisionReason").helperText || `${revisionReason.length}/2000`
              }
            />
          ) : null}

          {/* Hidden, not merely disabled: there is nothing for a read-only
              viewer to submit, and a greyed button invites a pointless click. */}
          {readOnly ? null : (
            <Box
              sx={{
                position: "sticky",
                bottom: 0,
                zIndex: 1,
                mt: 1,
                py: 1.5,
                bgcolor: "background.paper",
                borderTop: 1,
                borderColor: "divider",
                display: "flex",
                alignItems: "center",
                gap: 2,
                flexWrap: "wrap",
              }}
            >
              {hasQuestions ? (
                <Box sx={{ flex: "1 1 200px", minWidth: 0 }}>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                    {t("courses.assignment.answeredProgress", {
                      answered: answeredCount,
                      total: questions.length,
                    })}
                  </Typography>
                  <LinearProgress
                    variant="determinate"
                    value={(answeredCount / questions.length) * 100}
                    aria-hidden
                    sx={{ height: 6, borderRadius: 3 }}
                  />
                </Box>
              ) : (
                <Box sx={{ flex: 1 }} />
              )}
              <ModernButton
                onClick={handleSubmit}
                disabled={uploading}
                loading={busy}
                loadingPosition="start"
              >
                {busy
                  ? t("courses.assignment.submitting")
                  : submission
                    ? t("courses.assignment.resubmit")
                    : t("courses.assignment.submit")}
              </ModernButton>
            </Box>
          )}
        </Stack>
      ) : null}
    </Box>
  );
}

type TFn = (key: string, params?: Record<string, string | number>) => string;

function StatusCard({
  submission,
  assignment,
  canEdit,
  selfCheckOnly,
  onEdit,
  answerKeys,
  answerKeyPending,
  t,
}: {
  submission: Submission;
  assignment: AssignmentConfig;
  canEdit: boolean;
  /** The route keeps free-learner work out of the grading queue (Đ9/§5.9), so
   *  "awaiting grading" would be a promise nobody keeps (D-424). */
  selfCheckOnly: boolean;
  onEdit: () => void;
  answerKeys: AnswerKeyMap;
  answerKeyPending: boolean;
  t: TFn;
}) {
  const graded = submission.status === "GRADED";
  const returned = submission.status === "RETURNED";
  return (
    <Paper
      variant="outlined"
      sx={{
        p: { xs: 2, md: 3 },
        mb: 2,
        borderRadius: "var(--lh-radius-lg)",
        borderColor: graded ? "success.light" : returned ? "warning.light" : "divider",
      }}
    >
      <Stack direction="row" sx={{ alignItems: "center", gap: 1.5, mb: 1.5 }}>
        <Box
          sx={{
            flexShrink: 0,
            width: 40,
            height: 40,
            borderRadius: "var(--lh-radius-sm)",
            display: "grid",
            placeItems: "center",
            bgcolor: graded ? "success.main" : returned ? "warning.main" : "info.50",
            color: graded
              ? "success.contrastText"
              : returned
                ? "warning.contrastText"
                : "info.main",
          }}
        >
          {returned ? <RestoreIcon size={22} /> : <CheckCircleIcon size={22} />}
        </Box>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          {graded
            ? t("courses.assignment.gradedTitle")
            : returned
              ? t("courses.assignment.returnedTitle")
              : t("courses.assignment.submitted")}
        </Typography>
        {graded && submission.grade != null ? (
          <ModernChip
            tone="success"
            data-hand="grade"
            sx={{ ml: "auto", fontWeight: 600, fontFamily: "var(--lh-font-hand)" }}
            label={t("courses.assignment.gradeLabel", {
              grade: submission.grade,
              max: assignment.maxPoints,
            })}
          />
        ) : null}
      </Stack>

      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        {returned
          ? t("courses.assignment.returnedNote")
          : graded
            ? t("courses.assignment.submittedAt", {
                date: format(new Date(submission.submittedAt), "HH:mm dd/MM/yyyy"),
              })
            : selfCheckOnly
              ? t("courses.assignment.selfCheckNote")
              : t("courses.assignment.awaitingGrade")}
      </Typography>

      {/* Rubric breakdown */}
      {graded && submission.rubricScores?.length ? (
        <ModernGroupCard label={t("courses.assignment.rubricLabel")} sx={{ my: 1.5 }}>
          <Stack spacing={0.5}>
            {submission.rubricScores.map((r, i) => (
              <Stack key={i} direction="row" sx={{ justifyContent: "space-between" }}>
                <Typography variant="body2" color="text.secondary">
                  {r.title}
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}
                >
                  {r.score}
                </Typography>
              </Stack>
            ))}
          </Stack>
        </ModernGroupCard>
      ) : null}

      {/* Feedback */}
      {submission.feedback ? (
        <ModernGroupCard label={t("courses.assignment.feedbackLabel")} sx={{ my: 1.5 }}>
          <Typography
            variant="body2"
            data-hand="feedback"
            sx={{ whiteSpace: "pre-wrap", fontFamily: "var(--lh-font-hand)" }}
          >
            {submission.feedback}
          </Typography>
        </ModernGroupCard>
      ) : null}

      {/* Submitted work (read-only) */}
      {assignment.questions?.length ? (
        <Box sx={{ mt: 1.5 }}>
          <Divider sx={{ mb: 1.5 }} />
          <Box sx={{ maxWidth: 720 }}>
            {assignment.questions.map((q, i) => (
              <Box key={q.id} sx={{ mb: 2 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>
                  {i + 1}. {splitPrompt(q.prompt).title}
                </Typography>
                <AssignmentAnswerView
                  value={submission.answers?.[q.id]}
                  question={q}
                  emptyLabel={t("courses.assignment.noAnswer")}
                />
                <AssignmentAnswerKey entry={answerKeys[q.id]} />
              </Box>
            ))}
            {answerKeyPending ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 2 }}>
                {t("courses.assignment.answerKeyAfterGrading")}
              </Typography>
            ) : null}
            {/* The teacher deleted these questions after the student answered.
                Showing them is the whole point — never silently drop work. */}
            {submission.orphanAnswers?.length ? (
              <Box sx={{ mt: 2 }}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: "warning.main" }}>
                  {t("courses.assignment.orphanAnswers")}
                </Typography>
                {submission.orphanAnswers.map((id) => (
                  <Box key={id} sx={{ mt: 0.5 }}>
                    <AssignmentAnswerView
                      value={submission.answers?.[id]}
                      emptyLabel={t("courses.assignment.noAnswer")}
                    />
                  </Box>
                ))}
              </Box>
            ) : null}
          </Box>
        </Box>
      ) : !isEmptyDoc(submission.content) ? (
        <Box sx={{ mt: 1.5 }}>
          <Divider sx={{ mb: 1.5 }} />
          <Box sx={{ maxWidth: 720, display: "flow-root" }}>{renderDoc(submission.content)}</Box>
        </Box>
      ) : null}

      {submission.attachments?.length ? (
        <Box sx={{ mt: 1.5 }}>
          <Typography variant="caption" sx={{ fontWeight: 700 }}>
            {t("courses.assignment.attachments")}
          </Typography>
          <FileList files={submission.attachments} t={t} />
        </Box>
      ) : null}

      {canEdit ? (
        <Box sx={{ mt: 2 }}>
          <ModernButton
            buttonVariant="secondary"
            startIcon={<RestoreIcon size={18} />}
            onClick={onEdit}
          >
            {t("courses.assignment.editResubmit")}
          </ModernButton>
        </Box>
      ) : null}
    </Paper>
  );
}

function FileList({
  files,
  onRemove,
  t,
}: {
  files: Attachment[];
  onRemove?: (i: number) => void;
  t: TFn;
}) {
  if (!files.length) return null;
  return (
    <Stack spacing={0.5} sx={{ mt: 1 }}>
      {files.map((f, i) => (
        <Stack
          key={f.key}
          direction="row"
          sx={{
            alignItems: "center",
            gap: 1,
            px: 1.25,
            py: 0.75,
            borderRadius: "var(--lh-radius-sm)",
            bgcolor: "action.hover",
          }}
        >
          <PaperclipIcon size={18} sx={{ color: "text.secondary" }} />
          {f.url ? (
            <MuiLink
              href={f.url}
              target="_blank"
              rel="noopener"
              sx={{ flex: 1, minWidth: 0 }}
              noWrap
            >
              {f.name}
            </MuiLink>
          ) : (
            <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap>
              {f.name}
            </Typography>
          )}
          {f.url ? (
            <IconButton
              size="small"
              component="a"
              href={f.url}
              target="_blank"
              aria-label={t("courses.assignment.download")}
            >
              <DownloadIcon size={18} />
            </IconButton>
          ) : null}
          {onRemove ? (
            <IconButton
              size="small"
              color="error"
              onClick={() => onRemove(i)}
              aria-label={t("courses.assignment.removeFile")}
            >
              <TrashIcon size={18} />
            </IconButton>
          ) : null}
        </Stack>
      ))}
    </Stack>
  );
}
