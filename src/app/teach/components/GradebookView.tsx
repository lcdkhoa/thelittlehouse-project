"use client";

import { useState } from "react";
import Link from "next/link";
import { Box, LinearProgress, Stack, Typography } from "@mui/material";
import { DownloadIcon, LockIcon, SparkleIcon } from "@/components/icons";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernTable from "@/components/ModernTable";
import type { ModernTableColumn } from "@/components/ModernTable/types";
import { FEATURES } from "@/configs/features";
import { useEntitlements } from "@/contexts/EntitlementContext";
import { useOwnerFeature } from "@/contexts/OwnerEntitlementContext";
import { useAuth } from "@/contexts/AuthContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { apiFetch } from "@/lib/api-fetch";
import { serverErrorText } from "@/lib/resolve-field-error";
import { useTranslation } from "@/contexts/LocaleContext";
import { averageOnTen, formatAverage, formatScore } from "@/utils/gradebook-score";
import type { GradebookCell, GradebookItem, GradebookStudent } from "@/lib/gradebook";
import type { RiskLevel } from "@/lib/quiz-proctor";
import type { ExportSheetId } from "@/lib/export-sheets";
import ExportSheetsDialog from "./ExportSheetsDialog";
import IntegrityDetailDialog from "./IntegrityDetailDialog";

/** File name from `Content-Disposition` (RFC 5987 `filename*` first, then `filename`). */
function fileNameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      // Malformed percent-encoding — fall through to the ASCII name.
    }
  }
  const plain = /filename="([^"]+)"/i.exec(header);
  return plain ? plain[1] : null;
}

const RISK_TONE: Record<RiskLevel, "success" | "warning" | "error"> = {
  low: "success",
  medium: "warning",
  high: "error",
};

/** Vùng bấm quanh con số điểm, dẫn tới bài làm của đúng (học sinh × bài) đó. */
function CellLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Box
      component={Link}
      href={href}
      sx={{
        display: "inline-flex",
        alignItems: "center",
        px: 0.75,
        py: 0.25,
        borderRadius: "var(--lh-radius-xs)",
        color: "inherit",
        textDecoration: "none",
        "&:hover": { backgroundColor: "action.hover" },
        "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" },
      }}
    >
      {children}
    </Box>
  );
}

export default function GradebookView({
  courseId,
  items,
  students,
  page,
  pageSize,
  total,
  basePath,
  paginationParams,
  cellLinkBase,
  studentLinkBase,
  progress,
  gradeTarget,
  missingCodeCount = 0,
  createCodesHref = null,
  modules = [],
}: {
  courseId: string;
  items: GradebookItem[];
  students: GradebookStudent[];
  page: number;
  pageSize: number;
  total: number;
  /**
   * Base URL of the classroom hub's lesson route, e.g.
   * `/teach/classroom/<courseId>/lessons`. Set it and each ASSIGNMENT score cell
   * becomes a link to `<base>/<lessonId>?student=<userId>`.
   *
   * A plain string rather than a builder function on purpose: this is a Client
   * Component, and functions cannot cross the server→client boundary. QUIZ cells
   * are never linked — the system has no teacher-side attempt-review screen, so a
   * link there would lead to a page that does not exist.
   */
  cellLinkBase?: string;
  /**
   * Base URL of the classroom roster, e.g. `/teach/classroom/<courseId>/students`.
   * The student's name links to `<base>/<userId>` (+ `?class=` when a class is set).
   */
  studentLinkBase: string;
  /** userId → completion percent 0–100. Missing id ⇒ 0. */
  progress: Record<string, number>;
  /** "Grade N" primary button target; null ⇒ no button. */
  gradeTarget: { count: number; href: string } | null;
  /**
   * Number of class members without a student code. When > 0 and the export is
   * allowed, the gradebook warns that their Student code cells will be empty.
   */
  missingCodeCount?: number;
  /**
   * Link to the students page with the code dialog open. Rendered only when the
   * viewer may create codes (owner/admin); null hides the shortcut.
   */
  createCodesHref?: string | null;
  /**
   * Pagination base path. BẮT BUỘC từ D-283: mặc định cũ trỏ về
   * `/teach/courses/[id]/gradebook`, nay chỉ còn là trang chuyển hướng — một
   * caller quên truyền sẽ tạo link phân trang đi vòng qua redirect và rụng mất
   * `?page=`. Bắt buộc khai để trình biên dịch chặn chứ không để nó hỏng âm thầm.
   */
  basePath: string;
  /** Extra query params preserved on pagination links (e.g. `{ class: activeClassId }`). */
  paginationParams?: Record<string, string>;
  /** Danh sách module của khoá, dùng cho hộp thoại xuất (D-473). */
  modules?: readonly { id: string; title: string }[];
}) {
  const { t, locale } = useTranslation();
  const { user } = useAuth();
  // D-219: the server gates `gradebook_export` on the course OWNER's tier only,
  // so the padlock must too — never the actor's own plan (an Ultra co-teacher on
  // a Free owner's course would see an open button, then a 403). Admin bypasses.
  const ownerCanExport = useOwnerFeature(FEATURES.GRADEBOOK_EXPORT);
  const canExport = user?.role === "admin" || ownerCanExport;
  const { openUpgrade } = useEntitlements();
  const snackbar = useSnackbar();
  const [exporting, setExporting] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  // Export is per class (§13.8): without a class there is nothing to export.
  const exportClassId = paginationParams?.class;

  async function handleExport(sheets: ExportSheetId[], finalModuleId: string | null = null) {
    if (!exportClassId || exporting) return;
    setExporting(true);
    try {
      const finalModuleQuery = finalModuleId
        ? `&finalModule=${encodeURIComponent(finalModuleId)}`
        : "";
      const res = await apiFetch(
        `/api/courses/${courseId}/gradebook/export?format=xlsx&class=${encodeURIComponent(exportClassId)}&sheets=${encodeURIComponent(sheets.join(","))}${finalModuleQuery}`,
      );
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as {
          error?: string;
          code?: string;
        } | null;
        // FEATURE_LOCKED: apiFetch already opened the upgrade modal.
        if (json?.code !== "FEATURE_LOCKED") {
          snackbar.error(serverErrorText(t, json?.error, t("teach.gradebook.exportFailed")));
        }
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        fileNameFromDisposition(res.headers.get("Content-Disposition")) ?? "gradebook.xlsx";
      a.click();
      URL.revokeObjectURL(url);
      setExportOpen(false);
    } catch {
      snackbar.error(t("errors.network"));
    } finally {
      setExporting(false);
    }
  }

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
      width: "200px",
      renderFn: (r) => {
        const cls = paginationParams?.class;
        const href = `${studentLinkBase}/${r.user.id}${
          cls ? `?class=${encodeURIComponent(cls)}` : ""
        }`;
        return (
          <Box
            component={Link}
            href={href}
            sx={{
              fontWeight: 600,
              color: "text.primary",
              textDecoration: "none",
              "&:hover": { textDecoration: "underline" },
            }}
          >
            {r.user.name?.trim() || r.user.email}
          </Box>
        );
      },
    },
    ...items.map<ModernTableColumn<GradebookStudent>>((item) => ({
      key: item.lessonId,
      title: `${item.title} (/${item.max})`,
      align: "center" as const,
      renderFn: (r) => {
        const cell = r.cells[item.lessonId];
        const href =
          cellLinkBase && item.type === "ASSIGNMENT"
            ? `${cellLinkBase}/${item.lessonId}?student=${r.user.id}`
            : null;
        if (!cell || cell.score == null) {
          if (cell?.status === "SUBMITTED") {
            const status = (
              <Typography variant="body2" color="text.secondary">
                {t("teach.hub.student.statusSUBMITTED")}
              </Typography>
            );
            return href ? <CellLink href={href}>{status}</CellLink> : status;
          }
          if (cell?.status === "RETURNED") {
            const status = (
              <Typography variant="body2" color="text.secondary">
                {t("teach.hub.student.statusRETURNED")}
              </Typography>
            );
            return href ? <CellLink href={href}>{status}</CellLink> : status;
          }
          if (cell?.missing) {
            return (
              <Typography variant="body2" color="error.dark" sx={{ fontWeight: 600 }}>
                {t("teach.gradebook.missing")}
              </Typography>
            );
          }
          return (
            <Typography variant="body2" color="text.disabled">
              —
            </Typography>
          );
        }
        const score = (
          <Typography variant="body2" sx={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
            {formatScore(cell.score, locale)}
          </Typography>
        );
        return (
          <Stack spacing={0.5} sx={{ alignItems: "center" }}>
            {/* Chỉ CON SỐ được bọc link. Hai chip dưới đây có onClick riêng mở
                dialog — bọc chúng vào link nữa thì một cú bấm vừa mở dialog vừa
                nhảy trang. */}
            {href ? <CellLink href={href}>{score}</CellLink> : score}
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
        const avg = averageOnTen(items, r.cells);
        if (avg == null) {
          return (
            <Typography variant="body2" color="text.disabled">
              —
            </Typography>
          );
        }
        return (
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            {formatAverage(avg, locale)}
          </Typography>
        );
      },
    },
    {
      key: "progress",
      title: t("teach.gradebook.progress"),
      width: "160px",
      renderFn: (r) => {
        const pct = progress[r.user.id] ?? 0;
        return (
          <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
            <LinearProgress
              variant="determinate"
              value={pct}
              aria-label={t("teach.gradebook.progressLabel", { percent: pct })}
              sx={{ flex: 1 }}
            />
            <Typography variant="caption" color="text.secondary">
              {pct}%
            </Typography>
          </Stack>
        );
      },
    },
  ];

  return (
    <>
      {exportClassId ? (
        <>
          <Stack direction="row" sx={{ justifyContent: "flex-end", gap: 1, mb: 2 }}>
            <ModernButton
              buttonVariant="secondary"
              {...(canExport
                ? {
                    onClick: () => setExportOpen(true),
                    loading: exporting,
                    startIcon: <DownloadIcon size={18} />,
                  }
                : {
                    startIcon: <LockIcon size={18} />,
                    onClick: () => openUpgrade(FEATURES.GRADEBOOK_EXPORT),
                  })}
            >
              {t("teach.gradebook.export")}
            </ModernButton>
            {gradeTarget ? (
              <ModernButton
                component={Link}
                href={`${gradeTarget.href}?class=${encodeURIComponent(exportClassId)}`}
                buttonVariant="primary"
              >
                {t("teach.today.gradeAction", { count: gradeTarget.count })}
              </ModernButton>
            ) : null}
          </Stack>
          {canExport && missingCodeCount > 0 ? (
            <ModernAlert severity="warning" sx={{ mb: 2 }}>
              <Stack
                direction={{ xs: "column", sm: "row" }}
                sx={{ alignItems: { sm: "center" }, gap: 1 }}
              >
                <Typography variant="body2">
                  {t("teach.class.codes.exportMissing", { n: missingCodeCount })}
                </Typography>
                {createCodesHref ? (
                  <ModernButton
                    component={Link}
                    href={createCodesHref}
                    size="small"
                    startIcon={<SparkleIcon size={16} />}
                  >
                    {t("teach.class.codes.createFirst")}
                  </ModernButton>
                ) : null}
              </Stack>
            </ModernAlert>
          ) : null}
        </>
      ) : null}

      <Box sx={{ overflowX: "auto" }}>
        <ModernTable
          columns={columns}
          data={students}
          rowKey={(r) => r.user.id}
          paginated
          page={page}
          pageSize={pageSize}
          total={total}
          basePath={basePath}
          params={paginationParams}
          emptyMessage={t("teach.gradebook.empty")}
          stickyHeader
        />
      </Box>

      {students.length > 0 ? (
        <>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>
            {t("teach.gradebook.averageNote")}
          </Typography>
          {cellLinkBase ? (
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
              {t("teach.hub.gradebook.cellHint")}
            </Typography>
          ) : null}
        </>
      ) : null}

      <ExportSheetsDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        onExport={handleExport}
        loading={exporting}
        modules={modules}
        courseId={courseId}
      />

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
    </>
  );
}
