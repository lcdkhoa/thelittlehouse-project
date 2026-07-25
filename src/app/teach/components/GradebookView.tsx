"use client";

import { useState } from "react";
import { Avatar, Box, Stack, Typography } from "@mui/material";
import { DownloadIcon, LockIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
import ModernTable from "@/components/ModernTable";
import type { ModernTableColumn } from "@/components/ModernTable/types";
import { FEATURES } from "@/configs/features";
import { useEntitlements, useFeature } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import type { GradebookCell, GradebookItem, GradebookStudent } from "@/lib/gradebook";
import type { RiskLevel } from "@/lib/quiz-proctor";
import IntegrityDetailDialog from "./IntegrityDetailDialog";

const RISK_TONE: Record<RiskLevel, "success" | "warning" | "error"> = {
  low: "success",
  medium: "warning",
  high: "error",
};

export default function GradebookView({
  courseId,
  courseTitle,
  items,
  students,
  page,
  pageSize,
  total,
}: {
  courseId: string;
  courseTitle: string;
  items: GradebookItem[];
  students: GradebookStudent[];
  page: number;
  pageSize: number;
  total: number;
}) {
  const { t } = useTranslation();
  const { allowed: canExport } = useFeature(FEATURES.GRADEBOOK_EXPORT);
  const { openUpgrade } = useEntitlements();

  // Whichever cell the teacher clicked: the proctoring report (D-182) and/or the
  // audio listening history (D-251). `userId`/`lessonId` ride along because the
  // dialog fetches the per-play timeline lazily.
  const [detail, setDetail] = useState<{
    studentName: string;
    quizTitle: string;
    cell: GradebookCell;
    userId: string;
    lessonId: string;
  } | null>(null);

  const columns: ModernTableColumn<GradebookStudent>[] = [
    {
      key: "user",
      title: t("teach.gradebook.student"),
      width: "220px",
      renderFn: (r) => (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1.25 }}>
          <Avatar src={r.user.image ?? undefined} sx={{ width: 30, height: 30 }}>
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
    ...items.map<ModernTableColumn<GradebookStudent>>((item) => ({
      key: item.lessonId,
      title: item.title,
      align: "center" as const,
      renderFn: (r) => {
        const cell = r.cells[item.lessonId];
        if (!cell || cell.score == null) {
          // Distinguish "submitted, awaiting grade" from "nothing yet".
          if (cell?.status === "SUBMITTED" || cell?.status === "RETURNED") {
            return (
              <ModernChip tone="warning" label={t(`teach.submissions.status${cell.status}`)} />
            );
          }
          return (
            <Typography variant="body2" color="text.disabled">
              —
            </Typography>
          );
        }
        const pct = item.max > 0 ? (cell.score / item.max) * 100 : 0;
        const color = pct >= 70 ? "success.main" : pct >= 50 ? "warning.main" : "error.main";
        return (
          <Stack spacing={0.5} sx={{ alignItems: "center" }}>
            <Typography variant="body2" sx={{ fontWeight: 700, color }}>
              {cell.score}
              <Typography component="span" variant="caption" color="text.secondary">
                /{item.max}
              </Typography>
            </Typography>
            {/* Proctoring verdict for this sitting (D-182); absent = not proctored. */}
            {cell.integrity ? (
              <ModernChip
                tone={RISK_TONE[cell.integrity.risk]}
                label={t(`teach.gradebook.integrity.${cell.integrity.risk}`)}
                onClick={() =>
                  setDetail({
                    studentName: r.user.name,
                    quizTitle: item.title,
                    cell,
                    userId: r.user.id,
                    lessonId: item.lessonId,
                  })
                }
                sx={{ cursor: "pointer" }}
              />
            ) : null}
            {/* Audio listening summary (D-251). Independent of proctoring: a play
                budget works on every course, proctored or not. */}
            {item.type === "QUIZ" && (cell.audio?.limited ?? 0) > 0 ? (
              <ModernChip
                tone={cell.audio?.exceeded ? "warning" : "neutral"}
                label={t("teach.gradebook.listen.chip", {
                  used: cell.audio?.exhausted ?? 0,
                  total: cell.audio?.limited ?? 0,
                })}
                onClick={() =>
                  setDetail({
                    studentName: r.user.name,
                    quizTitle: item.title,
                    cell,
                    userId: r.user.id,
                    lessonId: item.lessonId,
                  })
                }
                sx={{ cursor: "pointer" }}
              />
            ) : null}
          </Stack>
        );
      },
    })),
    {
      key: "average",
      title: t("teach.gradebook.average"),
      align: "center",
      renderFn: (r) => {
        const pcts = items
          .map((i) => {
            const c = r.cells[i.lessonId];
            return c?.score != null && i.max > 0 ? (c.score / i.max) * 100 : null;
          })
          .filter((v): v is number => v != null);
        if (!pcts.length)
          return (
            <Typography variant="body2" color="text.disabled">
              —
            </Typography>
          );
        const avg = Math.round(pcts.reduce((s, v) => s + v, 0) / pcts.length);
        return (
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            {avg}%
          </Typography>
        );
      },
    },
  ];

  return (
    <Box
      sx={{ maxWidth: tokens.layout.wide, mx: "auto", px: { xs: 2, md: 3 }, py: { xs: 3, md: 5 } }}
    >
      <ModernBreadcrumb
        items={[
          { label: t("teach.title"), href: "/teach" },
          { label: courseTitle, href: `/teach/courses/${courseId}` },
          { label: t("teach.gradebook.title") },
        ]}
        sx={{ mb: 1.5 }}
      />
      <Stack
        direction={{ xs: "column", sm: "row" }}
        sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1.5, mb: 3 }}
      >
        <Box>
          <Typography
            component="span"
            sx={{
              display: "block",
              fontSize: 11,
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.1em",
              color: "secondary.dark",
            }}
          >
            {t("teach.gradebook.eyebrow")}
          </Typography>
          <Typography variant="h4">{t("teach.gradebook.title")}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t("teach.gradebook.subtitle")}
          </Typography>
        </Box>
        <ModernButton
          buttonVariant="secondary"
          {...(canExport
            ? {
                component: "a",
                href: `/api/courses/${courseId}/gradebook/export`,
                startIcon: <DownloadIcon size={18} />,
              }
            : {
                startIcon: <LockIcon size={18} />,
                onClick: () => openUpgrade(FEATURES.GRADEBOOK_EXPORT),
              })}
        >
          {t("teach.gradebook.export")}
        </ModernButton>
      </Stack>

      <Box sx={{ overflowX: "auto" }}>
        <ModernTable
          columns={columns}
          data={students}
          rowKey={(r) => r.user.id}
          paginated
          page={page}
          pageSize={pageSize}
          total={total}
          basePath={`/teach/courses/${courseId}/gradebook`}
          emptyMessage={t("teach.gradebook.empty")}
          stickyHeader
        />
      </Box>

      <IntegrityDetailDialog
        open={!!detail}
        onClose={() => setDetail(null)}
        studentName={detail?.studentName ?? ""}
        quizTitle={detail?.quizTitle ?? ""}
        cell={detail?.cell ?? null}
        courseId={courseId}
        userId={detail?.userId ?? null}
        lessonId={detail?.lessonId ?? null}
      />
    </Box>
  );
}
