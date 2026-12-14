"use client";

import {
  Avatar,
  Box,
  ButtonBase,
  Divider,
  Grid,
  IconButton,
  Link as MuiLink,
  Stack,
  Typography,
} from "@mui/material";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ModernAppPage from "@/components/ModernAppPage";
import { useShellLeaveGuard } from "@/components/AppShell/leave-guard";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { ChevronIcon, TrashIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { resolveFieldError, serverErrorMessage, serverErrorText } from "@/lib/resolve-field-error";
import { CHROME } from "@/styles/chrome";
import { formatDate } from "@/utils/format";
import type { AssignmentQuestion } from "@/lib/assignment-questions";
import type {
  CommentTemplateItem,
  OverdueStudent,
  RubricCriterion,
  SubmissionDetail,
  SubmissionRow,
} from "./types";
import { buildPatchBody, checkPointsDrift, computeEffectiveGrade } from "./grading-logic";
import SubmissionContentView from "./SubmissionContentView";

const STATUS_TONE: Record<SubmissionRow["status"], "info" | "success" | "warning"> = {
  SUBMITTED: "info",
  GRADED: "success",
  RETURNED: "warning",
};

function ReminderResultNotice({
  result,
  variant = "caption",
}: {
  result: { sent: number; skipped: number };
  variant?: "caption" | "body2";
}) {
  const { t } = useTranslation();
  if (result.sent === 0 && result.skipped === 0) {
    return (
      <Typography variant={variant} color="text.secondary">
        {t("teach.grading.noRemindersNeeded")}
      </Typography>
    );
  }
  if (result.sent === 0 && result.skipped > 0) {
    return (
      <Typography variant={variant} color="text.secondary">
        {t("teach.grading.allRemindedRecently")}
      </Typography>
    );
  }
  return (
    <Typography variant={variant} sx={{ color: "success.main", fontWeight: 600 }}>
      {t("teach.grading.reminderSent", { sent: result.sent })}
      {result.skipped > 0 && ` ${t("teach.grading.reminderSkipped", { skipped: result.skipped })}`}
    </Typography>
  );
}

export interface GradingDeskProps {
  lessonId: string;
  lessonTitle: string;
  courseId?: string;
  courseTitle: string;
  maxPoints: number;
  dueAt: string | null;
  rubric: { criteria: RubricCriterion[] } | null;
  questions?: AssignmentQuestion[] | null;
  overdueStudents: OverdueStudent[];
  initialSubmissionId?: string | null;
  initialStudentId?: string | null;
  classFilter?: { id: string; title: string | null } | null;
}

export default function GradingDesk({
  lessonId,
  lessonTitle,
  courseTitle,
  maxPoints,
  dueAt,
  rubric,
  questions = null,
  overdueStudents = [],
  initialSubmissionId = null,
  initialStudentId = null,
  classFilter = null,
}: GradingDeskProps) {
  const { t, locale } = useTranslation();
  const snackbar = useSnackbar();

  // ── Submissions state ──
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(true);

  // ── Selected student state ──
  // Key format: "sub:<id>" or "overdue:<userId>"
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [activeDetail, setActiveDetail] = useState<SubmissionDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const submissionReqCounter = useRef(0);

  // ── Grading form state ──
  const [grade, setGrade] = useState<number>(0);
  const [scores, setScores] = useState<number[]>([]);
  const [feedback, setFeedback] = useState<string>("");
  const [savingGrade, setSavingGrade] = useState(false);
  const [returningGrade, setReturningGrade] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [gradeFieldError, setGradeFieldError] = useState<string | null>(null);
  const [feedbackFieldError, setFeedbackFieldError] = useState<string | null>(null);
  const [allDoneMessage, setAllDoneMessage] = useState(false);

  // ── Unsaved changes tracking ──
  const [savedBaseline, setSavedBaseline] = useState<{
    grade: number;
    feedback: string;
    scores: number[];
  }>({ grade: 0, feedback: "", scores: [] });
  const feedbackInputRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const router = useRouter();
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [pendingTargetKey, setPendingTargetKey] = useState<string | null>(null);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  // ── Reminders state ──
  const [remindingId, setRemindingId] = useState<string | "ALL" | null>(null);
  const [remindAllResult, setRemindAllResult] = useState<{
    sent: number;
    skipped: number;
  } | null>(null);
  const [singleReminderResult, setSingleReminderResult] = useState<{
    sent: number;
    skipped: number;
  } | null>(null);

  // ── Comment templates state ──
  const [templates, setTemplates] = useState<CommentTemplateItem[]>([]);
  const [templatesError, setTemplatesError] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateLimitBanner, setTemplateLimitBanner] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CommentTemplateItem | null>(null);
  const [deletingTemplate, setDeletingTemplate] = useState(false);

  const autoOpened = useRef(false);

  // ── Sorted submissions: SUBMITTED (oldest first) → RETURNED → GRADED ──
  const sortedSubmissions = useMemo(() => {
    const submitted = submissions
      .filter((s) => s.status === "SUBMITTED")
      .sort((a, b) => new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime());
    const returned = submissions.filter((s) => s.status === "RETURNED");
    const graded = submissions.filter((s) => s.status === "GRADED");
    return [...submitted, ...returned, ...graded];
  }, [submissions]);

  // ── Combined selectable items list ──
  const selectableItems = useMemo(() => {
    const items: {
      key: string;
      kind: "SUBMISSION" | "OVERDUE";
      submission?: SubmissionRow;
      overdue?: OverdueStudent;
    }[] = [];
    for (const sub of sortedSubmissions) {
      items.push({ key: `sub:${sub.id}`, kind: "SUBMISSION", submission: sub });
    }
    for (const ov of overdueStudents) {
      items.push({ key: `overdue:${ov.userId}`, kind: "OVERDUE", overdue: ov });
    }
    return items;
  }, [sortedSubmissions, overdueStudents]);

  // ── Load submissions list ──
  const classFilterId = classFilter?.id;
  const loadSubmissions = useCallback(async () => {
    try {
      const query = classFilterId ? `?class=${encodeURIComponent(classFilterId)}` : "";
      const res = await fetch(`/api/lessons/${lessonId}/submissions${query}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "");
      setSubmissions(json.data.submissions ?? []);
    } catch {
      snackbar.error(t("teach.common.genericError"));
    } finally {
      setLoadingSubmissions(false);
    }
  }, [lessonId, classFilterId, t, snackbar]);

  useEffect(() => {
    void loadSubmissions();
  }, [loadSubmissions]);

  // ── Load comment templates ──
  useEffect(() => {
    fetch("/api/comment-templates")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((json) => {
        if (json.success && Array.isArray(json.data)) {
          setTemplates(json.data);
        } else {
          setTemplatesError(true);
        }
      })
      .catch(() => {
        setTemplatesError(true);
      });
  }, []);

  // ── Load submission detail ──
  const openSubmission = useCallback(
    async (submissionId: string) => {
      const reqId = ++submissionReqCounter.current;
      setActiveDetail(null);
      setLoadingDetail(true);
      setBannerError(null);
      setGradeFieldError(null);
      setFeedbackFieldError(null);
      try {
        const res = await fetch(`/api/submissions/${submissionId}`);
        const json = await res.json();
        if (submissionReqCounter.current !== reqId) return;
        if (!res.ok || !json.success) throw new Error(json.error ?? "");
        const detail: SubmissionDetail = json.data;
        setActiveDetail(detail);
        const initGrade = detail.grade ?? 0;
        const initFeedback = detail.feedback ?? "";
        setGrade(initGrade);
        setFeedback(initFeedback);

        let computedScores: number[] = [];
        if (questions?.length) {
          const byId = new Map(
            (detail.rubricScores ?? [])
              .filter((r) => r.questionId)
              .map((r) => [r.questionId, r.score]),
          );
          const byTitle = new Map((detail.rubricScores ?? []).map((r) => [r.title, r.score]));
          computedScores = questions.map((q) => byId.get(q.id) ?? byTitle.get(q.prompt) ?? 0);
        } else if (rubric) {
          const byTitle = new Map((detail.rubricScores ?? []).map((r) => [r.title, r.score]));
          computedScores = rubric.criteria.map((c) => byTitle.get(c.title) ?? 0);
        }
        setScores(computedScores);
        setSavedBaseline({
          grade: initGrade,
          feedback: initFeedback,
          scores: computedScores,
        });
      } catch (err) {
        if (submissionReqCounter.current !== reqId) return;
        setBannerError(serverErrorMessage(t, err, t("teach.common.genericError")));
      } finally {
        if (submissionReqCounter.current === reqId) {
          setLoadingDetail(false);
        }
      }
    },
    [questions, rubric, t],
  );

  // ── Select a student by key ──
  const selectStudentKey = useCallback(
    (key: string) => {
      setSelectedKey(key);
      setSingleReminderResult(null);
      setBannerError(null);
      setGradeFieldError(null);
      setFeedbackFieldError(null);
      setAllDoneMessage(false);
      if (key.startsWith("sub:")) {
        const subId = key.slice(4);
        void openSubmission(subId);
      } else {
        ++submissionReqCounter.current;
        setActiveDetail(null);
        setLoadingDetail(false);
      }
    },
    [openSubmission],
  );

  // ── Unsaved changes check ──
  const isDirty = useMemo(() => {
    if (!activeDetail || loadingDetail) return false;
    if (feedback !== savedBaseline.feedback) return true;
    if (questions?.length || rubric) {
      if (scores.length !== savedBaseline.scores.length) return true;
      for (let i = 0; i < scores.length; i++) {
        if (scores[i] !== savedBaseline.scores[i]) return true;
      }
    } else {
      if (grade !== savedBaseline.grade) return true;
    }
    return false;
  }, [activeDetail, loadingDetail, feedback, grade, scores, questions, rubric, savedBaseline]);

  // ── Unsaved feedback guard (browser navigation) ──
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  useShellLeaveGuard((href) => {
    if (!isDirty) return false;
    setPendingHref(href);
    setPendingTargetKey(null);
    setConfirmLeaveOpen(true);
    return true;
  });

  const requestSelectStudentKey = useCallback(
    (key: string) => {
      if (savingGrade || returningGrade) return;
      if (key === selectedKey) return;
      if (isDirty) {
        setPendingTargetKey(key);
        setPendingHref(null);
        setConfirmLeaveOpen(true);
        return;
      }
      selectStudentKey(key);
    },
    [savingGrade, returningGrade, selectedKey, isDirty, selectStudentKey],
  );

  // ── Auto-open initial target or default to first student ──
  useEffect(() => {
    if (autoOpened.current || loadingSubmissions) return;
    autoOpened.current = true;

    if (initialSubmissionId) {
      const target = sortedSubmissions.find((s) => s.id === initialSubmissionId);
      if (target) {
        selectStudentKey(`sub:${target.id}`);
        return;
      }
    }
    if (initialStudentId) {
      const targetSub = sortedSubmissions.find((s) => s.user.id === initialStudentId);
      if (targetSub) {
        selectStudentKey(`sub:${targetSub.id}`);
        return;
      }
      const targetOverdue = overdueStudents.find((s) => s.userId === initialStudentId);
      if (targetOverdue) {
        selectStudentKey(`overdue:${targetOverdue.userId}`);
        return;
      }
    }

    if (selectableItems.length > 0) {
      selectStudentKey(selectableItems[0].key);
    }
  }, [
    loadingSubmissions,
    initialSubmissionId,
    initialStudentId,
    sortedSubmissions,
    overdueStudents,
    selectableItems,
    selectStudentKey,
  ]);

  // ── J / K Keyboard Navigation ──
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (savingGrade || returningGrade) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = document.activeElement;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          (target as HTMLElement).isContentEditable)
      ) {
        return;
      }
      if (e.key === "j" || e.key === "J") {
        e.preventDefault();
        const currentIndex = selectableItems.findIndex((it) => it.key === selectedKey);
        if (currentIndex < selectableItems.length - 1) {
          requestSelectStudentKey(selectableItems[currentIndex + 1].key);
        }
      } else if (e.key === "k" || e.key === "K") {
        e.preventDefault();
        const currentIndex = selectableItems.findIndex((it) => it.key === selectedKey);
        if (currentIndex > 0) {
          requestSelectStudentKey(selectableItems[currentIndex - 1].key);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [savingGrade, returningGrade, selectableItems, selectedKey, requestSelectStudentKey]);

  // ── Effective grade calculations ──
  const effectiveGrade = computeEffectiveGrade({
    grade,
    scores,
    rubric,
    questions,
  });
  const pointsDrift = checkPointsDrift(questions, maxPoints);

  const currentSubId = selectedKey?.startsWith("sub:") ? selectedKey.slice(4) : null;
  // Giữ lại lựa chọn hiện tại khi bỏ lọc lớp
  const currentStudentId = (() => {
    if (!selectedKey) return null;
    if (selectedKey.startsWith("sub:")) {
      const subId = selectedKey.slice(4);
      if (activeDetail && activeDetail.id === subId) return activeDetail.user.id;
      return sortedSubmissions.find((s) => s.id === subId)?.user.id ?? null;
    }
    if (selectedKey.startsWith("overdue:")) return selectedKey.slice("overdue:".length);
    return null;
  })();
  const showAllParams = new URLSearchParams();
  if (currentSubId) showAllParams.set("submission", currentSubId);
  if (currentStudentId) showAllParams.set("student", currentStudentId);
  const showAllQuery = showAllParams.toString();
  const showAllHref = `/teach/grading/${lessonId}${showAllQuery ? `?${showAllQuery}` : ""}`;
  const isCurrentDetailActive = Boolean(
    activeDetail && selectedKey === `sub:${activeDetail.id}` && !loadingDetail,
  );

  // ── Save Grade / Return Submission ──
  const handleSaveGrade = async (status: "GRADED" | "RETURNED") => {
    if (!activeDetail || activeDetail.id !== currentSubId || loadingDetail) return;
    if (savingGrade || returningGrade) return;

    if (status === "GRADED") setSavingGrade(true);
    else setReturningGrade(true);

    setBannerError(null);
    setGradeFieldError(null);
    setFeedbackFieldError(null);

    const body = buildPatchBody({
      effectiveGrade,
      feedback,
      status,
      questions,
      rubric,
      scores,
    });

    try {
      const res = await fetch(`/api/submissions/${activeDetail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        const rawErr = json.error;
        if (json.field === "feedback") {
          setFeedbackFieldError(resolveFieldError(t, rawErr));
        } else if (json.field === "grade" && !questions?.length && !rubric) {
          setGradeFieldError(resolveFieldError(t, rawErr));
        } else if (res.status === 400 || res.status === 403 || json.field) {
          setBannerError(serverErrorText(t, rawErr, t("teach.common.genericError")));
        } else {
          snackbar.error(serverErrorMessage(t, rawErr, t("teach.common.genericError")));
        }
        return;
      }

      snackbar.success(
        status === "GRADED" ? t("teach.grading.saveSuccess") : t("teach.grading.returnSuccess"),
      );

      // Reset dirty values
      setSavedBaseline({
        grade: effectiveGrade,
        feedback,
        scores: [...scores],
      });

      // Update submissions list locally with new status
      const updatedList = submissions.map((s) =>
        s.id === activeDetail.id
          ? { ...s, status, grade: status === "RETURNED" ? null : effectiveGrade }
          : s,
      );
      setSubmissions(updatedList);

      if (status === "GRADED") {
        // Find next SUBMITTED student in list order, wrapping from start if needed
        const currentIndex = sortedSubmissions.findIndex((s) => s.id === activeDetail.id);
        let nextSubmitted: SubmissionRow | undefined;

        // Check forward
        for (let i = currentIndex + 1; i < sortedSubmissions.length; i++) {
          if (
            sortedSubmissions[i].status === "SUBMITTED" &&
            sortedSubmissions[i].id !== activeDetail.id
          ) {
            nextSubmitted = sortedSubmissions[i];
            break;
          }
        }
        // Wrap around from start
        if (!nextSubmitted) {
          for (let i = 0; i <= currentIndex; i++) {
            if (
              sortedSubmissions[i].status === "SUBMITTED" &&
              sortedSubmissions[i].id !== activeDetail.id
            ) {
              nextSubmitted = sortedSubmissions[i];
              break;
            }
          }
        }

        if (nextSubmitted) {
          selectStudentKey(`sub:${nextSubmitted.id}`);
        } else {
          setAllDoneMessage(true);
        }
      }
    } catch (err) {
      snackbar.error(serverErrorMessage(t, err, t("teach.common.genericError")));
    } finally {
      setSavingGrade(false);
      setReturningGrade(false);
    }
  };

  // ── Send Reminders ──
  const handleSendReminder = async (userIds?: string[], opts?: { all?: boolean }) => {
    const isAll = opts?.all ?? (!userIds || userIds.length === 0);
    // Khi đang lọc lớp mà danh sách quá hạn trống thì không gửi nhắc
    if (opts?.all && classFilter && (!userIds || userIds.length === 0)) return;
    if (remindingId !== null) return;
    setRemindingId(isAll ? "ALL" : (userIds?.[0] ?? "ALL"));

    try {
      const res = await fetch(`/api/lessons/${lessonId}/reminders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(userIds ? { userIds } : {}),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "");
      if (isAll) {
        setRemindAllResult(json.data);
      } else {
        setSingleReminderResult(json.data);
      }
    } catch (err) {
      snackbar.error(serverErrorMessage(t, err, t("teach.common.genericError")));
    } finally {
      setRemindingId(null);
    }
  };

  // ── Comment template actions ──
  const handleInsertTemplate = (tplText: string) => {
    setFeedback((prev) => {
      if (prev.length === 0) return tplText;
      if (prev.endsWith("\n")) return prev + tplText;
      return prev.replace(/[ \t]+$/, "") + " " + tplText;
    });
    setFeedbackFieldError(null);
    setTimeout(() => {
      feedbackInputRef.current?.focus();
    }, 0);
  };

  const handleSaveAsTemplate = async () => {
    const trimmed = feedback.trim();
    if (!trimmed) {
      setFeedbackFieldError(t("teach.grading.templateEmptyError"));
      return;
    }
    setFeedbackFieldError(null);
    setTemplateLimitBanner(false);
    setBannerError(null);
    setSavingTemplate(true);

    try {
      const res = await fetch("/api/comment-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        if (json.error === "COMMENT_TEMPLATE_LIMIT_REACHED") {
          setTemplateLimitBanner(true);
        } else if (json.field) {
          setFeedbackFieldError(resolveFieldError(t, json.error));
        } else if (res.status >= 500) {
          snackbar.error(serverErrorText(t, json.error, t("teach.common.genericError")));
        } else {
          setBannerError(serverErrorText(t, json.error, t("teach.common.genericError")));
        }
        return;
      }
      setTemplates((prev) => {
        // Máy chủ trả về mẫu đã tồn tại: không thêm trùng id vào danh sách
        if (prev.some((tpl) => tpl.id === json.data.id)) return prev;
        return [json.data, ...prev];
      });
    } catch (err) {
      snackbar.error(serverErrorMessage(t, err, t("teach.common.genericError")));
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async () => {
    if (!deleteTarget) return;
    setDeletingTemplate(true);
    try {
      const res = await fetch(`/api/comment-templates/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "");
      setTemplates((prev) => prev.filter((t) => t.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch {
      snackbar.error(t("teach.common.genericError"));
    } finally {
      setDeletingTemplate(false);
    }
  };

  // ── Progress statistics ──
  const gradedCount = submissions.filter((s) => s.status === "GRADED").length;
  const totalCount = submissions.length;

  const activeOverdue = selectedKey?.startsWith("overdue:")
    ? overdueStudents.find((o) => `overdue:${o.userId}` === selectedKey)
    : null;

  return (
    <ModernAppPage variant="workbench">
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          px: {
            xs: `${CHROME.pagePad.xs}px`,
            md: `${CHROME.pagePad.md}px`,
            lg: `${CHROME.pagePad.lg}px`,
          },
          py: { xs: 2, md: 3 },
        }}
      >
        {/* ── Top Header ── */}
        <Stack
          direction={{ xs: "column", sm: "row" }}
          sx={{
            justifyContent: "space-between",
            alignItems: { xs: "flex-start", sm: "center" },
            gap: 2,
            pb: 2,
            mb: 3,
            borderBottom: "1px solid",
            borderColor: "divider",
          }}
        >
          <Box>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              {courseTitle}
            </Typography>
            <Typography variant="h5" component="h1" sx={{ fontWeight: 700 }}>
              {lessonTitle}
            </Typography>
            <Stack direction="row" spacing={2} sx={{ mt: 0.5, alignItems: "center" }}>
              <Typography variant="caption" color="text.secondary">
                {dueAt
                  ? t("teach.grading.due", {
                      date: formatDate(dueAt, locale, { withTime: true }),
                    })
                  : t("teach.grading.noDueDate")}
              </Typography>
              <Typography variant="caption" sx={{ fontWeight: 600, color: "primary.main" }}>
                {t("teach.grading.gradedProgress", { graded: gradedCount, total: totalCount })}
              </Typography>
            </Stack>
          </Box>
          <ModernButton
            component={Link}
            href="/teach"
            buttonVariant="ghost"
            size="small"
            startIcon={<ChevronIcon size={16} sx={{ transform: "rotate(90deg)" }} />}
          >
            {t("teach.grading.backToToday")}
          </ModernButton>
        </Stack>

        {/* ── Three Columns (Desktop) / Vertical Stack (< 900px) ── */}
        <Grid container spacing={3}>
          {/* ── Left Column: Student List ── */}
          <Grid size={{ xs: 12, md: 3.5, lg: 3 }}>
            <Box
              sx={{
                p: 2,
                borderRadius: "var(--lh-radius-lg)",
                border: "1px solid",
                borderColor: "divider",
                backgroundColor: "background.paper",
              }}
            >
              {classFilter && (
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: "center", flexWrap: "wrap", mb: 1.5 }}
                >
                  <Typography variant="body2" color="text.secondary">
                    {t("teach.grading.classFilter", {
                      title: classFilter.title ?? t("teach.class.openClassLabel"),
                    })}
                  </Typography>
                  <MuiLink
                    component="a"
                    href={showAllHref}
                    variant="body2"
                    sx={{ fontWeight: 600 }}
                  >
                    {t("teach.grading.showAll")}
                  </MuiLink>
                </Stack>
              )}

              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5 }}>
                {t("teach.grading.submittedGroup")} ({sortedSubmissions.length})
              </Typography>

              <Stack
                direction={{ xs: "row", md: "column" }}
                spacing={1}
                sx={{
                  overflowX: { xs: "auto", md: "hidden" },
                  overflowY: { xs: "hidden", md: "auto" },
                  maxHeight: { xs: "none", md: 450 },
                  pb: { xs: 1, md: 0 },
                  pr: { xs: 0, md: 0.5 },
                }}
              >
                {sortedSubmissions.map((sub) => {
                  const isSelected = selectedKey === `sub:${sub.id}`;
                  return (
                    <ButtonBase
                      key={sub.id}
                      component="div"
                      role="button"
                      tabIndex={0}
                      aria-current={isSelected ? "true" : undefined}
                      onClick={() => requestSelectStudentKey(`sub:${sub.id}`)}
                      sx={{
                        display: "block",
                        textAlign: "left",
                        width: { xs: "auto", md: "100%" },
                        minWidth: { xs: 180, md: "auto" },
                        maxWidth: { xs: 240, md: "none" },
                        flexShrink: { xs: 0, md: 1 },
                        p: 1.25,
                        borderRadius: "var(--lh-radius-md)",
                        cursor: "pointer",
                        border: "1px solid",
                        borderColor: isSelected ? "primary.main" : "divider",
                        backgroundColor: isSelected ? "action.selected" : "background.paper",
                        transition: "all 0.15s ease",
                        "&:hover": {
                          backgroundColor: "action.hover",
                        },
                      }}
                    >
                      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                        <Avatar src={sub.user.image ?? undefined} sx={{ width: 28, height: 28 }}>
                          {sub.user.name?.[0]?.toUpperCase() ?? "U"}
                        </Avatar>
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                            {sub.user.name || sub.user.email || t("teach.grading.unnamedStudent")}
                          </Typography>
                          <Stack
                            direction="row"
                            spacing={0.5}
                            sx={{ alignItems: "center", mt: 0.25 }}
                          >
                            <ModernChip
                              size="small"
                              tone={STATUS_TONE[sub.status]}
                              label={t(`teach.grading.status${sub.status}`)}
                            />
                            {sub.grade != null && (
                              <Typography variant="caption" sx={{ fontWeight: 700 }}>
                                {sub.grade}/{maxPoints}
                              </Typography>
                            )}
                          </Stack>
                        </Box>
                      </Stack>
                    </ButtonBase>
                  );
                })}
              </Stack>

              {/* ── Unsubmitted (Overdue) Group ── */}
              {overdueStudents.length > 0 && (
                <Box sx={{ mt: 3, pt: 2, borderTop: "1px solid", borderColor: "divider" }}>
                  <Stack
                    direction="row"
                    sx={{ justifyContent: "space-between", alignItems: "center", mb: 1.5 }}
                  >
                    <Typography
                      variant="subtitle2"
                      sx={{ fontWeight: 700, color: "text.secondary" }}
                    >
                      {t("teach.grading.unsubmittedGroup")} ({overdueStudents.length})
                    </Typography>
                    <ModernButton
                      size="small"
                      buttonVariant="secondary"
                      loading={remindingId === "ALL"}
                      disabled={remindingId !== null}
                      onClick={() =>
                        void handleSendReminder(
                          classFilter ? overdueStudents.map((s) => s.userId) : undefined,
                          { all: true },
                        )
                      }
                    >
                      {t("teach.grading.remindAll", { count: overdueStudents.length })}
                    </ModernButton>
                  </Stack>

                  {remindAllResult && (
                    <Box sx={{ mb: 1.5 }}>
                      <ReminderResultNotice result={remindAllResult} variant="caption" />
                    </Box>
                  )}

                  <Stack
                    direction={{ xs: "row", md: "column" }}
                    spacing={1}
                    sx={{
                      overflowX: { xs: "auto", md: "hidden" },
                      overflowY: { xs: "hidden", md: "auto" },
                      maxHeight: { xs: "none", md: 240 },
                      pb: { xs: 1, md: 0 },
                      pr: { xs: 0, md: 0.5 },
                    }}
                  >
                    {overdueStudents.map((ov) => {
                      const isSelected = selectedKey === `overdue:${ov.userId}`;
                      return (
                        <ButtonBase
                          key={ov.userId}
                          component="div"
                          role="button"
                          tabIndex={0}
                          aria-current={isSelected ? "true" : undefined}
                          onClick={() => requestSelectStudentKey(`overdue:${ov.userId}`)}
                          sx={{
                            display: "block",
                            textAlign: "left",
                            width: { xs: "auto", md: "100%" },
                            minWidth: { xs: 160, md: "auto" },
                            maxWidth: { xs: 220, md: "none" },
                            flexShrink: { xs: 0, md: 1 },
                            p: 1.25,
                            borderRadius: "var(--lh-radius-md)",
                            cursor: "pointer",
                            border: "1px solid",
                            borderColor: isSelected ? "primary.main" : "divider",
                            backgroundColor: isSelected ? "action.selected" : "background.paper",
                            "&:hover": {
                              backgroundColor: "action.hover",
                            },
                          }}
                        >
                          <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                            {ov.name || t("teach.grading.unnamedStudent")}
                          </Typography>
                          <ModernChip
                            size="small"
                            tone="warning"
                            label={t("teach.grading.statusOVERDUE")}
                          />
                        </ButtonBase>
                      );
                    })}
                  </Stack>
                </Box>
              )}

              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", mt: 2, textAlign: "center" }}
              >
                {t("teach.grading.shortcutHint")}
              </Typography>
            </Box>
          </Grid>

          {/* ── Middle Column: Submission Content / Unsubmitted State ── */}
          <Grid size={{ xs: 12, md: 5, lg: 5.5 }}>
            <Box
              sx={{
                p: 2.5,
                borderRadius: "var(--lh-radius-lg)",
                border: "1px solid",
                borderColor: "divider",
                backgroundColor: "background.paper",
                minHeight: 450,
              }}
            >
              {!loadingSubmissions &&
              sortedSubmissions.length === 0 &&
              overdueStudents.length === 0 ? (
                <Box
                  sx={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    py: 8,
                    textAlign: "center",
                  }}
                >
                  <Typography variant="body1" color="text.secondary" sx={{ fontWeight: 500 }}>
                    {t("teach.grading.emptyDesk")}
                  </Typography>
                </Box>
              ) : activeOverdue ? (
                <Box
                  sx={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    py: 6,
                    textAlign: "center",
                  }}
                >
                  <Typography variant="body1" sx={{ fontWeight: 500, mb: 2 }}>
                    {t("teach.grading.unsubmittedMessage")}
                  </Typography>
                  <ModernButton
                    buttonVariant="secondary"
                    loading={remindingId === activeOverdue.userId}
                    disabled={remindingId !== null}
                    onClick={() => void handleSendReminder([activeOverdue.userId])}
                  >
                    {t("teach.grading.remindOne")}
                  </ModernButton>
                  {singleReminderResult && (
                    <Box sx={{ mt: 2 }}>
                      <ReminderResultNotice result={singleReminderResult} variant="body2" />
                    </Box>
                  )}
                </Box>
              ) : (
                <SubmissionContentView
                  detail={activeDetail}
                  questions={questions}
                  loading={loadingDetail}
                />
              )}
            </Box>
          </Grid>

          {/* ── Right Column: Grading Controls ── */}
          <Grid size={{ xs: 12, md: 3.5, lg: 3.5 }}>
            {bannerError && (
              <ModernAlert severity="error" sx={{ mb: 2 }}>
                {bannerError}
              </ModernAlert>
            )}
            {isCurrentDetailActive && activeDetail ? (
              <Box
                sx={{
                  p: 2.5,
                  borderRadius: "var(--lh-radius-md)",
                  border: "1px solid",
                  borderColor: "divider",
                  backgroundColor: "background.paper",
                }}
              >
                {allDoneMessage && (
                  <ModernAlert severity="success" sx={{ mb: 2 }}>
                    {t("teach.grading.allDone")}
                  </ModernAlert>
                )}
                {templateLimitBanner && (
                  <ModernAlert severity="warning" sx={{ mb: 2 }}>
                    {t("teach.grading.templateLimitReached")}
                  </ModernAlert>
                )}

                {/* ── Scoring section ── */}
                {questions?.length ? (
                  <Box sx={{ mb: 2.5 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                      {t("teach.grading.gradeWithMax", { max: maxPoints })}: {effectiveGrade}
                    </Typography>
                    <Stack spacing={1.5}>
                      {questions.map((q, i) => (
                        <ModernTextField
                          key={q.id}
                          id={`question-score-${q.id}`}
                          label={t("teach.grading.questionScore", {
                            index: i + 1,
                            prompt: q.prompt,
                            max: q.maxPoints,
                          })}
                          type="number"
                          size="small"
                          value={scores[i] ?? 0}
                          onChange={(e) => {
                            const val = Math.max(
                              0,
                              Math.min(q.maxPoints, Number(e.target.value) || 0),
                            );
                            setScores((prev) => {
                              const next = [...prev];
                              next[i] = val;
                              return next;
                            });
                          }}
                        />
                      ))}
                    </Stack>
                  </Box>
                ) : rubric ? (
                  <Box sx={{ mb: 2.5 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                      {t("teach.grading.gradeWithMax", { max: maxPoints })}: {effectiveGrade}
                    </Typography>
                    <Stack spacing={1.5}>
                      {rubric.criteria.map((c, i) => (
                        <ModernTextField
                          key={c.title}
                          id={`rubric-score-${i}`}
                          label={t("teach.grading.criteriaScore", {
                            title: c.title,
                            max: c.maxPoints,
                          })}
                          type="number"
                          size="small"
                          value={scores[i] ?? 0}
                          onChange={(e) => {
                            const val = Math.max(
                              0,
                              Math.min(c.maxPoints, Number(e.target.value) || 0),
                            );
                            setScores((prev) => {
                              const next = [...prev];
                              next[i] = val;
                              return next;
                            });
                          }}
                        />
                      ))}
                    </Stack>
                  </Box>
                ) : (
                  <Box sx={{ mb: 2.5 }}>
                    <ModernTextField
                      id="submission-grade-input"
                      label={t("teach.grading.gradeWithMax", { max: maxPoints })}
                      type="number"
                      size="small"
                      value={grade}
                      error={Boolean(gradeFieldError)}
                      helperText={gradeFieldError}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(maxPoints, Number(e.target.value) || 0));
                        setGrade(val);
                        if (gradeFieldError) setGradeFieldError(null);
                      }}
                    />
                  </Box>
                )}

                {pointsDrift && (
                  <ModernAlert severity="warning" sx={{ mb: 2 }}>
                    {t("teach.grading.pointsDrift")}
                  </ModernAlert>
                )}

                <Divider sx={{ my: 2 }} />

                {/* ── Feedback Textarea ── */}
                <Box sx={{ mb: 2 }}>
                  <ModernTextField
                    id="submission-feedback-input"
                    label={t("teach.grading.feedback")}
                    multiline
                    rows={3}
                    inputRef={feedbackInputRef}
                    value={feedback}
                    onChange={(e) => {
                      setFeedback(e.target.value);
                      if (feedbackFieldError) setFeedbackFieldError(null);
                    }}
                    placeholder={t("teach.grading.feedbackPlaceholder")}
                    error={Boolean(feedbackFieldError)}
                    helperText={feedbackFieldError}
                  />
                </Box>

                {/* ── Comment templates ── */}
                <Box sx={{ mb: 2 }}>
                  <Stack
                    direction="row"
                    sx={{ justifyContent: "space-between", alignItems: "center", mb: 1 }}
                  >
                    <Typography variant="caption" sx={{ fontWeight: 700, color: "text.secondary" }}>
                      {t("teach.grading.templates")}
                    </Typography>
                    <ModernButton
                      size="small"
                      buttonVariant="ghost"
                      loading={savingTemplate}
                      onClick={() => void handleSaveAsTemplate()}
                    >
                      {t("teach.grading.saveAsTemplate")}
                    </ModernButton>
                  </Stack>

                  {templatesError ? (
                    <Typography variant="caption" color="text.secondary">
                      {t("teach.grading.templatesLoadError")}
                    </Typography>
                  ) : (
                    <Stack direction="row" spacing={0.75} sx={{ flexWrap: "wrap", gap: 0.75 }}>
                      {templates.map((tpl) => (
                        <Box
                          key={tpl.id}
                          sx={{
                            display: "inline-flex",
                            alignItems: "center",
                            borderRadius: "var(--lh-radius-md)",
                            border: "1px solid",
                            borderColor: "divider",
                            backgroundColor: "background.paper",
                            maxWidth: 220,
                            overflow: "hidden",
                          }}
                        >
                          <ButtonBase
                            component="button"
                            type="button"
                            tabIndex={0}
                            onClick={() => handleInsertTemplate(tpl.text)}
                            sx={{
                              px: 1,
                              py: 0.5,
                              textAlign: "left",
                              minWidth: 0,
                              flex: 1,
                              "&:hover": { backgroundColor: "action.hover" },
                            }}
                          >
                            <Typography variant="caption" noWrap>
                              {tpl.text}
                            </Typography>
                          </ButtonBase>
                          <IconButton
                            size="small"
                            aria-label={t("teach.grading.deleteTemplate")}
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget(tpl);
                            }}
                            sx={{ p: 0.25, mr: 0.5 }}
                          >
                            <TrashIcon size={12} />
                          </IconButton>
                        </Box>
                      ))}
                    </Stack>
                  )}
                </Box>

                {/* ── Feedback Preview (Hand font) ── */}
                <Box
                  data-hand="feedback-preview"
                  sx={{
                    p: 1.5,
                    borderRadius: "var(--lh-radius-md)",
                    border: "1px dashed",
                    borderColor: "divider",
                    backgroundColor: "background.paper",
                    minHeight: 50,
                    fontFamily: "var(--lh-font-hand)",
                    lineHeight: 1.4,
                    whiteSpace: "pre-wrap",
                    mb: 2.5,
                  }}
                >
                  {feedback || (
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ fontStyle: "italic", fontFamily: "inherit" }}
                    >
                      {t("teach.grading.feedbackPreview")}
                    </Typography>
                  )}
                </Box>

                {/* ── Action Buttons ── */}
                {/* "Trả bài, sang em tiếp theo" is the ONLY primary button on the screen */}
                <Stack spacing={1}>
                  <ModernButton
                    buttonVariant="primary"
                    loading={savingGrade}
                    disabled={
                      savingGrade ||
                      returningGrade ||
                      loadingDetail ||
                      !activeDetail ||
                      activeDetail.id !== currentSubId
                    }
                    onClick={() => void handleSaveGrade("GRADED")}
                    fullWidth
                  >
                    {t("teach.grading.returnAndNext")}
                  </ModernButton>

                  <ModernButton
                    buttonVariant="secondary"
                    loading={returningGrade}
                    disabled={
                      savingGrade ||
                      returningGrade ||
                      loadingDetail ||
                      !activeDetail ||
                      activeDetail.id !== currentSubId
                    }
                    onClick={() => void handleSaveGrade("RETURNED")}
                    fullWidth
                  >
                    {t("teach.grading.returnForRevision")}
                  </ModernButton>
                </Stack>
              </Box>
            ) : null}
          </Grid>
        </Grid>

        {/* ── Delete Template Confirmation Dialog ── */}
        <ModernDialog
          open={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          title={t("teach.grading.deleteTemplate")}
          footer={
            <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
              <ModernButton
                buttonVariant="ghost"
                onClick={() => setDeleteTarget(null)}
                disabled={deletingTemplate}
              >
                {t("common.cancel")}
              </ModernButton>
              <ModernButton
                buttonVariant="danger"
                loading={deletingTemplate}
                onClick={() => void handleDeleteTemplate()}
              >
                {t("common.delete")}
              </ModernButton>
            </Stack>
          }
        >
          <Typography variant="body2">{t("teach.grading.deleteTemplateConfirm")}</Typography>
        </ModernDialog>

        {/* ── Unsaved Changes Confirmation Dialog ── */}
        <ModernDialog
          open={confirmLeaveOpen}
          onClose={() => {
            setConfirmLeaveOpen(false);
            setPendingTargetKey(null);
            setPendingHref(null);
          }}
          title={t("teach.grading.confirmLeaveTitle")}
          footer={
            <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
              <ModernButton
                buttonVariant="ghost"
                onClick={() => {
                  setConfirmLeaveOpen(false);
                  setPendingTargetKey(null);
                  setPendingHref(null);
                }}
              >
                {t("teach.grading.confirmLeaveStay")}
              </ModernButton>
              <ModernButton
                buttonVariant="danger"
                onClick={() => {
                  setConfirmLeaveOpen(false);
                  if (pendingHref) {
                    const href = pendingHref;
                    setPendingHref(null);
                    router.push(href);
                  } else if (pendingTargetKey) {
                    selectStudentKey(pendingTargetKey);
                    setPendingTargetKey(null);
                  }
                }}
              >
                {t("teach.grading.confirmLeaveAction")}
              </ModernButton>
            </Stack>
          }
        >
          <Typography variant="body2">{t("teach.grading.confirmLeaveMessage")}</Typography>
        </ModernDialog>
      </Box>
    </ModernAppPage>
  );
}
