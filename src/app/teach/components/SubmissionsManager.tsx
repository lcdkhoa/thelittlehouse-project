"use client";

import {
  Avatar,
  Box,
  Divider,
  IconButton,
  Link as MuiLink,
  Stack,
  Typography,
} from "@mui/material";
import { format } from "date-fns";
import { useCallback, useEffect, useRef, useState } from "react";
import { isEmptyDoc, renderDoc } from "@/components/BlockEditor/render/renderDoc";
import { ChevronIcon, PaperclipIcon, DownloadIcon } from "@/components/icons";
import GroupCard from "@/components/GroupCard";
import {
  orphanAnswerIds,
  questionPointsSum,
  readAnswers,
  type AssignmentQuestion,
} from "@/lib/assignment-questions";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernFormDrawer, { DrawerSection } from "@/components/ModernFormDrawer";
import ModernTable from "@/components/ModernTable";
import ModernTextField from "@/components/ModernTextField";
import type { ModernTableColumn } from "@/components/ModernTable/types";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { tokens } from "@/styles/color";
import { serverErrorMessage } from "@/lib/resolve-field-error";

interface RubricCriterion {
  title: string;
  description?: string;
  maxPoints: number;
}
interface Attachment {
  key: string;
  name: string;
  size: number;
  mime: string;
  url?: string | null;
}
interface Row {
  id: string;
  status: "SUBMITTED" | "GRADED" | "RETURNED";
  grade: number | null;
  submittedAt: string;
  user: { id: string; name: string; email: string; image: string | null };
}
interface Detail extends Row {
  feedback: string | null;
  rubricScores: { title: string; score: number; questionId?: string }[] | null;
  content: unknown;
  attachments: Attachment[];
}

type TFn = (key: string, params?: Record<string, string | number>) => string;

/** One submitted answer, read-only — a plain string (SHORT) or a doc (LONG). */
function AnswerBody({ value, t }: { value: unknown; t: TFn }) {
  if (typeof value === "string") {
    return value.trim() ? (
      <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
        {value}
      </Typography>
    ) : (
      <Typography variant="body2" color="text.secondary">
        {t("teach.submissions.noText")}
      </Typography>
    );
  }
  if (value != null && !isEmptyDoc(value)) {
    return <Box sx={{ display: "flow-root", fontSize: "0.95rem" }}>{renderDoc(value)}</Box>;
  }
  return (
    <Typography variant="body2" color="text.secondary">
      {t("teach.submissions.noText")}
    </Typography>
  );
}

/**
 * A multi-question submission laid out question by question, each with the
 * teacher's own sample answer beside it for reference (D-256).
 *
 * Answers whose question has since been deleted are listed at the end rather
 * than dropped — that work is the student's, and losing it silently is the worst
 * outcome available here.
 */
function GradedAnswers({
  questions,
  content,
  t,
}: {
  questions: AssignmentQuestion[];
  content: unknown;
  t: TFn;
}) {
  const { answers } = readAnswers(content);
  const orphans = orphanAnswerIds(questions, answers);
  return (
    <>
      {questions.map((q, i) => (
        <Box key={q.id} sx={{ mb: 2.5 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>
            {i + 1}. {q.prompt} ({q.maxPoints})
          </Typography>
          <AnswerBody value={answers[q.id]} t={t} />
          {q.sample || q.explanation ? (
            <GroupCard label={t("teach.submissions.sampleForGrading")} sx={{ mt: 1 }}>
              <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                {[q.sample, q.explanation].filter(Boolean).join("\n\n")}
              </Typography>
            </GroupCard>
          ) : null}
        </Box>
      ))}
      {orphans.map((id) => (
        <Box key={id} sx={{ mb: 2 }}>
          <Typography variant="caption" sx={{ fontWeight: 700, color: "warning.main" }}>
            {t("teach.submissions.orphanAnswer")}
          </Typography>
          <AnswerBody value={answers[id]} t={t} />
        </Box>
      ))}
    </>
  );
}

const STATUS_COLOR: Record<Row["status"], "info" | "success" | "warning"> = {
  SUBMITTED: "info",
  GRADED: "success",
  RETURNED: "warning",
};

export default function SubmissionsManager({
  lessonId,
  lessonTitle,
  maxPoints,
  rubric,
  questions = null,
  embedded = false,
  heading,
  initialSubmissionId = null,
  initialStudentId = null,
  enrolledCount = null,
}: {
  lessonId: string;
  lessonTitle: string;
  maxPoints: number;
  rubric: { criteria: RubricCriterion[] } | null;
  /**
   * Writing questions with their sample answers (D-256). Teacher-side only — the
   * samples are the reference used while grading. null = the legacy single box.
   */
  questions?: AssignmentQuestion[] | null;
  /**
   * Render inside a shell that already provides the page frame — the classroom
   * hub's course layout (breadcrumb + course title + tabs). Drops this component's
   * own breadcrumb and outer width/padding so the two don't stack; the standalone
   * `/teach/lessons/[id]/submissions` page leaves it off and is unchanged.
   */
  embedded?: boolean;
  /** Heading text. Defaults to "Bài nộp"; embedded callers pass the lesson title. */
  heading?: string;
  /** Open this submission's grading drawer once the list has loaded. */
  initialSubmissionId?: string | null;
  /** Same, but addressed by student — used when arriving from a gradebook cell. */
  initialStudentId?: string | null;
  /** Enrolled learners, for the "x/y submitted" heading. null hides the heading. */
  enrolledCount?: number | null;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  // Keyed by outcome (D-347/D5): "Return for revision" and "Save grade" sit side
  // by side in the drawer footer, so one flag would spin both.
  const [busyAction, setBusyAction] = useState<"GRADED" | "RETURNED" | null>(null);
  const busy = busyAction !== null;
  const [error, setError] = useState<string | null>(null);
  // Deep-link is a one-shot: reopening the drawer on every reload of `rows`
  // (which `load()` does after each save) would trap the grader on one student.
  const autoOpened = useRef(false);

  // Grading drawer state.
  const [active, setActive] = useState<Detail | null>(null);
  const [grade, setGrade] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [scores, setScores] = useState<number[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/lessons/${lessonId}/submissions`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "");
      setRows(json.data.submissions ?? []);
    } catch {
      setError(t("teach.common.genericError"));
    } finally {
      setLoading(false);
    }
  }, [lessonId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  // With a rubric — or with per-question scoring (D-256) — the grade is the sum
  // of the per-item scores (kept in sync).
  const hasQuestions = !!questions?.length;
  const rubricSum = scores.reduce((s, v) => s + (v || 0), 0);
  const effectiveGrade = rubric || hasQuestions ? rubricSum : grade;
  // The teacher changed a question's max points after grading. Never rewrite a
  // grade that has already been given — just say the totals no longer line up.
  const pointsDrift = hasQuestions && questionPointsSum(questions) !== maxPoints;

  const openGrade = async (row: Row) => {
    setError(null);
    try {
      const res = await fetch(`/api/submissions/${row.id}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "");
      const detail: Detail = json.data;
      setActive(detail);
      setGrade(detail.grade ?? 0);
      setFeedback(detail.feedback ?? "");
      if (questions?.length) {
        // Match on questionId; fall back to the prompt only for rows graded
        // before ids were stored (D-256).
        const byId = new Map(
          (detail.rubricScores ?? [])
            .filter((r) => r.questionId)
            .map((r) => [r.questionId, r.score]),
        );
        const byTitle = new Map((detail.rubricScores ?? []).map((r) => [r.title, r.score]));
        setScores(questions.map((q) => byId.get(q.id) ?? byTitle.get(q.prompt) ?? 0));
      } else if (rubric) {
        const byTitle = new Map((detail.rubricScores ?? []).map((r) => [r.title, r.score]));
        setScores(rubric.criteria.map((c) => byTitle.get(c.title) ?? 0));
      } else {
        setScores([]);
      }
    } catch {
      setError(t("teach.common.genericError"));
    }
  };

  // Lối vào từ hàng đợi / ô sổ điểm chỉ đích danh một bài — mở sẵn ngăn kéo đó.
  useEffect(() => {
    if (autoOpened.current || loading || rows.length === 0) return;
    if (!initialSubmissionId && !initialStudentId) return;
    const target = initialSubmissionId
      ? rows.find((r) => r.id === initialSubmissionId)
      : rows.find((r) => r.user.id === initialStudentId);
    // Đánh dấu kể cả khi không tìm thấy (bài đã bị xoá, học sinh rời lớp): nếu
    // không thì mỗi lần `load()` chạy lại sẽ thử mở lại một lần nữa.
    autoOpened.current = true;
    if (target) void openGrade(target);
    // `openGrade` được tạo mới mỗi lần render nên không đưa vào deps được; hiệu
    // ứng này vốn chỉ chạy đúng một lần và đã tự chặn bằng `autoOpened`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, rows, initialSubmissionId, initialStudentId]);

  const ungradedCount = rows.filter(
    (r) => r.status === "SUBMITTED" || r.status === "RETURNED",
  ).length;

  /** Bài liền trước/sau trong đúng danh sách đang hiện. Không vòng lại đầu. */
  const activeIndex = active ? rows.findIndex((r) => r.id === active.id) : -1;
  const goRelative = (delta: -1 | 1) => {
    const next = rows[activeIndex + delta];
    if (next) void openGrade(next);
  };

  const grade_ = async (status: "GRADED" | "RETURNED") => {
    if (!active) return;
    setBusyAction(status);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        grade: effectiveGrade,
        feedback: feedback || null,
        status,
      };
      if (questions?.length) {
        body.rubricScores = questions.map((q, i) => ({
          questionId: q.id,
          // `title` is kept for human-readable history; matching is by id.
          title: q.prompt.slice(0, 200),
          score: scores[i] ?? 0,
        }));
      } else if (rubric) {
        body.rubricScores = rubric.criteria.map((c, i) => ({
          title: c.title,
          score: scores[i] ?? 0,
        }));
      }
      const res = await fetch(`/api/submissions/${active.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.common.genericError"));
      snackbar.success(t("teach.submissions.graded"));
      setActive(null);
      await load();
    } catch (e) {
      setError(serverErrorMessage(t, e, t("teach.common.genericError")));
    } finally {
      setBusyAction(null);
    }
  };

  const columns: ModernTableColumn<Row>[] = [
    {
      key: "user",
      title: t("teach.submissions.student"),
      renderFn: (r) => (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1.25 }}>
          <Avatar src={r.user.image ?? undefined} sx={{ width: 32, height: 32 }}>
            {r.user.name?.[0]?.toUpperCase()}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
              {r.user.name}
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap>
              {r.user.email}
            </Typography>
          </Box>
        </Stack>
      ),
    },
    {
      key: "status",
      title: t("teach.submissions.status"),
      renderFn: (r) => (
        <ModernChip
          size="small"
          tone={STATUS_COLOR[r.status]}
          label={t(`teach.submissions.status${r.status}`)}
        />
      ),
    },
    {
      key: "submittedAt",
      title: t("teach.submissions.submittedAt"),
      renderFn: (r) => (
        <Typography variant="body2" color="text.secondary">
          {format(new Date(r.submittedAt), "HH:mm dd/MM/yyyy")}
        </Typography>
      ),
    },
    {
      key: "grade",
      title: t("teach.submissions.grade"),
      align: "right",
      renderFn: (r) =>
        r.grade != null ? (
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            {r.grade}/{maxPoints}
          </Typography>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {t("teach.submissions.ungraded")}
          </Typography>
        ),
    },
  ];

  return (
    <Box
      sx={
        embedded
          ? undefined
          : {
              maxWidth: tokens.layout.wide,
              mx: "auto",
              px: { xs: 2, md: 3 },
              py: { xs: 3, md: 5 },
            }
      }
    >
      {embedded ? null : (
        <ModernBreadcrumb
          items={[
            { label: t("teach.title"), href: "/teach" },
            { label: lessonTitle, href: `/teach/lessons/${lessonId}` },
            { label: t("teach.submissions.title") },
          ]}
          sx={{ mb: 1.5 }}
        />
      )}
      <Typography variant={embedded ? "h5" : "h4"} sx={{ mb: 0.5 }}>
        {heading ?? t("teach.submissions.title")}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: enrolledCount == null ? 3 : 1 }}>
        {t("teach.submissions.subtitle")}
      </Typography>
      {enrolledCount != null ? (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, flexWrap: "wrap", mb: 3 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {t("teach.hub.submissions.heading", {
              submitted: rows.length,
              total: enrolledCount,
            })}
          </Typography>
          {ungradedCount > 0 ? (
            <ModernChip
              size="small"
              tone="warning"
              label={t("teach.hub.submissions.ungradedChip", { count: ungradedCount })}
            />
          ) : null}
          {/* Chỉ nói "chưa nộp" khi con số dương: enrolledCount có thể nhỏ hơn số
              bài nộp nếu học sinh rời lớp sau khi đã nộp. */}
          {enrolledCount - rows.length > 0 ? (
            <ModernChip
              size="small"
              tone="neutral"
              label={t("teach.hub.submissions.missingChip", {
                count: enrolledCount - rows.length,
              })}
            />
          ) : null}
        </Stack>
      ) : null}

      {error ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </ModernAlert>
      ) : null}

      <ModernTable
        columns={columns}
        data={rows}
        rowKey="id"
        loading={loading}
        paginated={false}
        emptyMessage={t("teach.submissions.empty")}
        onRowClick={openGrade}
      />

      {/* Grading drawer */}
      <ModernFormDrawer
        open={!!active}
        onClose={() => setActive(null)}
        title={t("teach.submissions.drawerTitle")}
        headerAction={
          // Chấm liên tiếp nhiều bài mà phải đóng/mở lại ngăn kéo từng em là chỗ
          // tốn thời gian nhất của công việc này.
          <>
            <IconButton
              size="small"
              aria-label={t("teach.hub.submissions.prev")}
              disabled={busy || activeIndex <= 0}
              onClick={() => goRelative(-1)}
            >
              <ChevronIcon size={18} sx={{ transform: "rotate(180deg)" }} />
            </IconButton>
            <IconButton
              size="small"
              aria-label={t("teach.hub.submissions.next")}
              disabled={busy || activeIndex < 0 || activeIndex >= rows.length - 1}
              onClick={() => goRelative(1)}
            >
              <ChevronIcon size={18} />
            </IconButton>
          </>
        }
        footer={
          <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
            <ModernButton
              buttonVariant="straw"
              onClick={() => grade_("RETURNED")}
              disabled={busy}
              loading={busyAction === "RETURNED"}
            >
              {t("teach.submissions.returnForRevision")}
            </ModernButton>
            <ModernButton
              buttonVariant="primary"
              onClick={() => grade_("GRADED")}
              disabled={busy}
              loading={busyAction === "GRADED"}
            >
              {t("teach.submissions.saveGrade")}
            </ModernButton>
          </Stack>
        }
      >
        <LoadingOverlay open={busy} />
        {active ? (
          <>
            <DrawerSection title={t("teach.submissions.work")}>
              <Stack direction="row" sx={{ alignItems: "center", gap: 1.25, mb: 1 }}>
                <Avatar src={active.user.image ?? undefined} sx={{ width: 28, height: 28 }}>
                  {active.user.name?.[0]?.toUpperCase()}
                </Avatar>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {active.user.name}
                </Typography>
              </Stack>
              {questions?.length ? (
                <GradedAnswers questions={questions} content={active.content} t={t} />
              ) : isEmptyDoc(active.content) ? (
                <Typography variant="body2" color="text.secondary">
                  {t("teach.submissions.noText")}
                </Typography>
              ) : (
                <Box sx={{ display: "flow-root", fontSize: "0.95rem" }}>
                  {renderDoc(active.content)}
                </Box>
              )}
              {active.attachments.length ? (
                <Box sx={{ mt: 1.5 }}>
                  {/* Đ-7: đây KHÔNG phải nhãn trường — nó gắn cho một danh sách
                      tệp chỉ-đọc, không có control nào. Bọc nó trong ModernField
                      sẽ dựng ra một `role="group"` rỗng nghĩa. */}
                  <Typography variant="subtitle2" sx={{ mb: 0.75 }}>
                    {t("teach.submissions.attachments")}
                  </Typography>
                  <Stack spacing={0.5}>
                    {active.attachments.map((a) => (
                      <Stack
                        key={a.key}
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
                        <PaperclipIcon size={18} sx={{ color: "text.secondary" }} />
                        <MuiLink
                          href={a.url ?? "#"}
                          target="_blank"
                          rel="noopener"
                          sx={{ flex: 1, minWidth: 0 }}
                          noWrap
                        >
                          {a.name}
                        </MuiLink>
                        {a.url ? (
                          <MuiLink
                            href={a.url}
                            target="_blank"
                            rel="noopener"
                            aria-label={t("teach.submissions.download")}
                          >
                            <DownloadIcon size={18} />
                          </MuiLink>
                        ) : null}
                      </Stack>
                    ))}
                  </Stack>
                </Box>
              ) : null}
            </DrawerSection>

            <Divider />

            <DrawerSection title={t("teach.submissions.grade")}>
              {questions?.length ? (
                <Stack spacing={1.5}>
                  {questions.map((q, i) => (
                    <Box key={q.id}>
                      {/* Nhãn ĐỘNG dựng từ dữ liệu — chuyển nguyên xi, không
                          i18n hoá. `id` mang chỉ số để mỗi hàng có tên riêng. */}
                      <ModernTextField
                        id={`submission-question-${i}`}
                        label={`${i + 1}. ${q.prompt.slice(0, 80)} (${q.maxPoints})`}
                        labelPlacement="above"
                        type="number"
                        value={scores[i] ?? 0}
                        onChange={(e) =>
                          setScores((s) => {
                            const next = [...s];
                            next[i] = Math.max(0, Math.min(q.maxPoints, Number(e.target.value)));
                            return next;
                          })
                        }
                        sx={{ width: 120 }}
                      />
                    </Box>
                  ))}
                  <Typography variant="subtitle2">
                    {t("teach.submissions.gradeField", { max: maxPoints })}: {effectiveGrade}
                  </Typography>
                  {pointsDrift ? (
                    <ModernAlert severity="warning">
                      {t("teach.submissions.pointsDrift")}
                    </ModernAlert>
                  ) : null}
                </Stack>
              ) : rubric ? (
                <Stack spacing={1.5}>
                  {rubric.criteria.map((c, i) => (
                    <Box key={i}>
                      <ModernTextField
                        id={`submission-criterion-${i}`}
                        label={`${c.title} (${c.maxPoints})`}
                        labelPlacement="above"
                        type="number"
                        value={scores[i] ?? 0}
                        onChange={(e) =>
                          setScores((s) => {
                            const next = [...s];
                            next[i] = Math.max(0, Math.min(c.maxPoints, Number(e.target.value)));
                            return next;
                          })
                        }
                        sx={{ width: 120 }}
                      />
                    </Box>
                  ))}
                  <Typography variant="subtitle2">
                    {t("teach.submissions.gradeField", { max: maxPoints })}: {effectiveGrade}
                  </Typography>
                </Stack>
              ) : (
                <Box>
                  <ModernTextField
                    id="submission-grade"
                    label={t("teach.submissions.gradeField", { max: maxPoints })}
                    labelPlacement="above"
                    type="number"
                    value={grade}
                    onChange={(e) =>
                      setGrade(Math.max(0, Math.min(maxPoints, Number(e.target.value))))
                    }
                    sx={{ width: 160 }}
                  />
                </Box>
              )}
            </DrawerSection>

            <DrawerSection title={t("teach.submissions.feedback")}>
              {/* Ô duy nhất trong DrawerSection "Feedback", nên nhãn nhìn thấy
                  sẽ trùng tiêu đề section. Dùng nhãn ẨN, tái dùng đúng khoá của
                  tiêu đề — không thêm khoá i18n mới cho một chuỗi đã có. */}
              <ModernTextField
                id="submission-feedback"
                aria-label={t("teach.submissions.feedback")}
                multiline
                minRows={3}
                fullWidth
                placeholder={t("teach.submissions.feedbackPlaceholder")}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
              />
            </DrawerSection>
          </>
        ) : null}
      </ModernFormDrawer>
    </Box>
  );
}
