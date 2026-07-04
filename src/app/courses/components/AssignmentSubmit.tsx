"use client";

import {
  AttachFileOutlined,
  CheckCircleOutlined,
  CloudUploadOutlined,
  DeleteOutlined,
  DownloadOutlined,
  GradeOutlined,
  ReplayOutlined,
  ScheduleOutlined,
} from "@mui/icons-material";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  IconButton,
  Link as MuiLink,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import { format } from "date-fns";
import { useCallback, useEffect, useRef, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import { isEmptyDoc, renderDoc } from "@/components/BlockEditor/render/renderDoc";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import SubmissionEditor from "./SubmissionEditor";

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
  submissionTypes: ("TEXT" | "FILE")[];
  maxFileSizeMB: number;
  maxFiles: number;
  rubric: { criteria: { title: string; maxPoints: number }[] } | null;
}
interface Submission {
  status: "SUBMITTED" | "GRADED" | "RETURNED";
  grade: number | null;
  feedback: string | null;
  rubricScores: { title: string; score: number }[] | null;
  content: unknown;
  attachments: Attachment[] | null;
  submittedAt: string;
}

/**
 * ASSIGNMENT player surface: shows the submission status/grade card and, when
 * the student may (re)submit, the text editor + file uploader. Submitting marks
 * the lesson complete server-side (SUBMIT_ASSIGNMENT). See Phase 11 / D-135.
 */
export default function AssignmentSubmit({
  lessonId,
  isAuthenticated,
  preview,
}: {
  lessonId: string;
  isAuthenticated: boolean;
  preview: boolean;
}) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<"teacher" | "student" | null>(null);
  const [assignment, setAssignment] = useState<AssignmentConfig | null>(null);
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState<unknown>(null);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/lessons/${lessonId}/submissions`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "");
      setRole(json.data.role);
      setAssignment(json.data.assignment ?? null);
      const sub: Submission | null = json.data.submission ?? null;
      setSubmission(sub);
      if (!sub) {
        setEditing(true);
      } else {
        setContent(sub.content ?? null);
        setFiles(sub.attachments ?? []);
        setEditing(false);
      }
    } catch {
      setError(t("courses.assignment.submitError"));
    } finally {
      setLoading(false);
    }
  }, [lessonId, t]);

  useEffect(() => {
    if (!isAuthenticated || preview) {
      setLoading(false);
      return;
    }
    void load();
  }, [isAuthenticated, preview, load]);

  if (preview) {
    return (
      <ModernAlert severity="info" sx={{ mt: 2 }}>
        {t("courses.assignment.previewNote")}
      </ModernAlert>
    );
  }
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
  if (!assignment) return null;
  // Owner/admin viewing their own course player — no submission form.
  if (role === "teacher") {
    return (
      <ModernAlert severity="info" sx={{ mt: 2 }}>
        {t("courses.assignment.previewNote")}
      </ModernAlert>
    );
  }

  const now = new Date();
  const due = assignment.dueAt ? new Date(assignment.dueAt) : null;
  const overdue = due ? now > due : false;
  const closed = overdue && !assignment.allowLate;
  const allowsText = assignment.submissionTypes.includes("TEXT");
  const allowsFile = assignment.submissionTypes.includes("FILE");
  const graded = submission?.status === "GRADED";
  const canEdit = !graded && !closed;

  const handleFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setUploading(true);
    setError(null);
    try {
      const added: Attachment[] = [];
      for (const file of Array.from(list)) {
        if (files.length + added.length >= assignment.maxFiles) break;
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch(`/api/lessons/${lessonId}/submissions/upload`, {
          method: "POST",
          body: fd,
        });
        const json = await res.json();
        if (!res.ok || !json.success)
          throw new Error(json.error ?? t("courses.assignment.uploadError"));
        added.push(json.data);
      }
      setFiles((f) => [...f, ...added]);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("courses.assignment.uploadError"));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/lessons/${lessonId}/submissions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: allowsText ? content : undefined,
          attachments: allowsFile ? files : [],
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success)
        throw new Error(json.error ?? t("courses.assignment.submitError"));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("courses.assignment.submitError"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ mt: 3 }}>
      <Divider sx={{ mb: 3 }} />

      {/* Due date + status header */}
      <Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", gap: 1.5, mb: 2 }}>
        <Chip
          icon={<GradeOutlined />}
          label={`${assignment.maxPoints} ${t("courses.player.type.assignment").toLowerCase()}`}
          size="small"
          variant="outlined"
        />
        {due ? (
          <Chip
            icon={<ScheduleOutlined />}
            size="small"
            color={closed ? "error" : overdue ? "warning" : "default"}
            variant="outlined"
            label={t("courses.assignment.dueAt", { date: format(due, "HH:mm dd/MM/yyyy") })}
          />
        ) : null}
      </Stack>

      {error ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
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
          onEdit={() => setEditing(true)}
          t={t}
        />
      ) : null}

      {/* Submission form */}
      {editing && (canEdit || !submission) && !closed ? (
        <Paper
          variant="outlined"
          sx={{ p: { xs: 2, md: 3 }, borderRadius: `${tokens.radius.lg}px` }}
        >
          <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>
            {t("courses.assignment.yourWork")}
          </Typography>

          {allowsText ? <SubmissionEditor initialContent={content} onChange={setContent} /> : null}

          {allowsFile ? (
            <Box sx={{ mt: allowsText ? 2 : 0 }}>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                hidden
                onChange={(e) => handleFiles(e.target.files)}
              />
              <Button
                variant="outlined"
                startIcon={uploading ? <CircularProgress size={16} /> : <CloudUploadOutlined />}
                disabled={uploading || files.length >= assignment.maxFiles}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploading ? t("courses.assignment.uploading") : t("courses.assignment.addFiles")}
              </Button>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", mt: 0.75 }}
              >
                {t("courses.assignment.fileHint", {
                  count: assignment.maxFiles,
                  size: assignment.maxFileSizeMB,
                })}
              </Typography>
              <FileList
                files={files}
                onRemove={(i) => setFiles((f) => f.filter((_, idx) => idx !== i))}
                t={t}
              />
            </Box>
          ) : null}

          <Box sx={{ mt: 2.5, textAlign: "right" }}>
            <Button variant="contained" onClick={submit} disabled={busy || uploading}>
              {busy
                ? t("courses.assignment.submitting")
                : submission
                  ? t("courses.assignment.resubmit")
                  : t("courses.assignment.submit")}
            </Button>
          </Box>
        </Paper>
      ) : null}
    </Box>
  );
}

type TFn = (key: string, params?: Record<string, string | number>) => string;

function StatusCard({
  submission,
  assignment,
  canEdit,
  onEdit,
  t,
}: {
  submission: Submission;
  assignment: AssignmentConfig;
  canEdit: boolean;
  onEdit: () => void;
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
        borderRadius: `${tokens.radius.lg}px`,
        borderColor: graded ? "success.light" : returned ? "warning.light" : "divider",
      }}
    >
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1.5 }}>
        {graded ? (
          <CheckCircleOutlined color="success" />
        ) : returned ? (
          <ReplayOutlined color="warning" />
        ) : (
          <CheckCircleOutlined color="action" />
        )}
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          {graded
            ? t("courses.assignment.gradedTitle")
            : returned
              ? t("courses.assignment.returnedTitle")
              : t("courses.assignment.submitted")}
        </Typography>
        {graded && submission.grade != null ? (
          <Chip
            color="success"
            size="small"
            sx={{ ml: "auto", fontWeight: 700 }}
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
            : t("courses.assignment.awaitingGrade")}
      </Typography>

      {/* Rubric breakdown */}
      {graded && submission.rubricScores?.length ? (
        <Box sx={{ my: 1.5 }}>
          <Typography variant="caption" sx={{ fontWeight: 700 }}>
            {t("courses.assignment.rubricLabel")}
          </Typography>
          <Stack spacing={0.5} sx={{ mt: 0.5 }}>
            {submission.rubricScores.map((r, i) => (
              <Stack key={i} direction="row" sx={{ justifyContent: "space-between" }}>
                <Typography variant="body2" color="text.secondary">
                  {r.title}
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {r.score}
                </Typography>
              </Stack>
            ))}
          </Stack>
        </Box>
      ) : null}

      {/* Feedback */}
      {submission.feedback ? (
        <Box sx={{ my: 1.5 }}>
          <Typography variant="caption" sx={{ fontWeight: 700 }}>
            {t("courses.assignment.feedbackLabel")}
          </Typography>
          <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", mt: 0.25 }}>
            {submission.feedback}
          </Typography>
        </Box>
      ) : null}

      {/* Submitted work (read-only) */}
      {!isEmptyDoc(submission.content) ? (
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
          <Button variant="outlined" startIcon={<ReplayOutlined />} onClick={onEdit}>
            {t("courses.assignment.editResubmit")}
          </Button>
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
            borderRadius: `${tokens.radius.sm}px`,
            bgcolor: "action.hover",
          }}
        >
          <AttachFileOutlined sx={{ fontSize: 18, color: "text.secondary" }} />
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
              <DownloadOutlined fontSize="small" />
            </IconButton>
          ) : null}
          {onRemove ? (
            <IconButton
              size="small"
              onClick={() => onRemove(i)}
              aria-label={t("courses.assignment.removeFile")}
            >
              <DeleteOutlined fontSize="small" />
            </IconButton>
          ) : null}
        </Stack>
      ))}
    </Stack>
  );
}
