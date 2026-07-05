"use client";

import { AttachFileOutlined, DownloadOutlined } from "@mui/icons-material";
import {
  Avatar,
  Box,
  Button,
  Chip,
  Divider,
  Link as MuiLink,
  Stack,
  Typography,
} from "@mui/material";
import { format } from "date-fns";
import { useCallback, useEffect, useState } from "react";
import { isEmptyDoc, renderDoc } from "@/components/BlockEditor/render/renderDoc";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
import ModernFormDrawer, { DrawerSection, FieldLabel } from "@/components/ModernFormDrawer";
import ModernTable from "@/components/ModernTable";
import ModernTextField from "@/components/ModernTextField";
import type { ModernTableColumn } from "@/components/ModernTable/types";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { tokens } from "@/styles/color";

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
  rubricScores: { title: string; score: number }[] | null;
  content: unknown;
  attachments: Attachment[];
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
}: {
  lessonId: string;
  lessonTitle: string;
  maxPoints: number;
  rubric: { criteria: RubricCriterion[] } | null;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  // With a rubric the grade is the sum of per-criterion scores (kept in sync).
  const rubricSum = scores.reduce((s, v) => s + (v || 0), 0);
  const effectiveGrade = rubric ? rubricSum : grade;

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
      if (rubric) {
        const byTitle = new Map((detail.rubricScores ?? []).map((r) => [r.title, r.score]));
        setScores(rubric.criteria.map((c) => byTitle.get(c.title) ?? 0));
      } else {
        setScores([]);
      }
    } catch {
      setError(t("teach.common.genericError"));
    }
  };

  const grade_ = async (status: "GRADED" | "RETURNED") => {
    if (!active) return;
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        grade: effectiveGrade,
        feedback: feedback || null,
        status,
      };
      if (rubric) {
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
      setError(e instanceof Error ? e.message : t("teach.common.genericError"));
    } finally {
      setBusy(false);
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
        <Chip
          size="small"
          color={STATUS_COLOR[r.status]}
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
      sx={{ maxWidth: tokens.layout.wide, mx: "auto", px: { xs: 2, md: 3 }, py: { xs: 3, md: 5 } }}
    >
      <ModernBreadcrumb
        items={[
          { label: t("teach.title"), href: "/teach" },
          { label: lessonTitle, href: `/teach/lessons/${lessonId}` },
          { label: t("teach.submissions.title") },
        ]}
        sx={{ mb: 1.5 }}
      />
      <Typography variant="h4" sx={{ mb: 0.5 }}>
        {t("teach.submissions.title")}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {t("teach.submissions.subtitle")}
      </Typography>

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
        footer={
          <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
            <Button
              color="warning"
              variant="outlined"
              onClick={() => grade_("RETURNED")}
              disabled={busy}
            >
              {t("teach.submissions.returnForRevision")}
            </Button>
            <Button variant="contained" onClick={() => grade_("GRADED")} disabled={busy}>
              {t("teach.submissions.saveGrade")}
            </Button>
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
              {isEmptyDoc(active.content) ? (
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
                  <FieldLabel label={t("teach.submissions.attachments")} />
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
                        <AttachFileOutlined sx={{ fontSize: 18, color: "text.secondary" }} />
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
                            <DownloadOutlined fontSize="small" />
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
              {rubric ? (
                <Stack spacing={1.5}>
                  {rubric.criteria.map((c, i) => (
                    <Box key={i}>
                      <FieldLabel label={`${c.title} (${c.maxPoints})`} />
                      <ModernTextField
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
                  <FieldLabel label={t("teach.submissions.gradeField", { max: maxPoints })} />
                  <ModernTextField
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
              <ModernTextField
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
