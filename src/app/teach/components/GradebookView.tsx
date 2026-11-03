"use client";

import { useState } from "react";
import Link from "next/link";
import { Avatar, Box, Stack, Typography } from "@mui/material";
import { DownloadIcon, LockIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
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
import { tokens } from "@/styles/color";
import type { GradebookCell, GradebookItem, GradebookStudent } from "@/lib/gradebook";
import type { RiskLevel } from "@/lib/quiz-proctor";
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
  courseTitle,
  items,
  students,
  page,
  pageSize,
  total,
  cellLinkBase,
  embedded = false,
  basePath,
  paginationParams,
}: {
  courseId: string;
  courseTitle: string;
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
  /** Drop the breadcrumb + page title when a parent shell already renders them. */
  embedded?: boolean;
  /**
   * Pagination base path. BẮT BUỘC từ D-283: mặc định cũ trỏ về
   * `/teach/courses/[id]/gradebook`, nay chỉ còn là trang chuyển hướng — một
   * caller quên truyền sẽ tạo link phân trang đi vòng qua redirect và rụng mất
   * `?page=`. Bắt buộc khai để trình biên dịch chặn chứ không để nó hỏng âm thầm.
   */
  basePath: string;
  /** Extra query params preserved on pagination links (e.g. `{ class: activeClassId }`). */
  paginationParams?: Record<string, string>;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  // D-219: the server gates `gradebook_export` on the course OWNER's tier only,
  // so the padlock must too — never the actor's own plan (an Ultra co-teacher on
  // a Free owner's course would see an open button, then a 403). Admin bypasses.
  const ownerCanExport = useOwnerFeature(FEATURES.GRADEBOOK_EXPORT);
  const canExport = user?.role === "admin" || ownerCanExport;
  const { openUpgrade } = useEntitlements();
  const snackbar = useSnackbar();
  const [exporting, setExporting] = useState(false);
  // Export is per class (§13.8): without a class there is nothing to export.
  const exportClassId = paginationParams?.class;

  async function handleExport() {
    if (!exportClassId || exporting) return;
    setExporting(true);
    try {
      const res = await apiFetch(
        `/api/courses/${courseId}/gradebook/export?format=xlsx&class=${encodeURIComponent(exportClassId)}`,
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
        const href =
          cellLinkBase && item.type === "ASSIGNMENT"
            ? `${cellLinkBase}/${item.lessonId}?student=${r.user.id}`
            : null;
        if (!cell || cell.score == null) {
          // Distinguish "submitted, awaiting grade" from "nothing yet".
          if (cell?.status === "SUBMITTED" || cell?.status === "RETURNED") {
            const chip = (
              <ModernChip tone="warning" label={t(`teach.submissions.status${cell.status}`)} />
            );
            return href ? <CellLink href={href}>{chip}</CellLink> : chip;
          }
          return (
            <Typography variant="body2" color="text.disabled">
              —
            </Typography>
          );
        }
        const pct = item.max > 0 ? (cell.score / item.max) * 100 : 0;
        const color = pct >= 70 ? "success.main" : pct >= 50 ? "warning.main" : "error.main";
        const score = (
          <Typography variant="body2" sx={{ fontWeight: 700, color }}>
            {cell.score}
            <Typography component="span" variant="caption" color="text.secondary">
              /{item.max}
            </Typography>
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
            { label: courseTitle, href: `/teach/courses/${courseId}` },
            { label: t("teach.gradebook.title") },
          ]}
          sx={{ mb: 1.5 }}
        />
      )}
      <Stack
        direction={{ xs: "column", sm: "row" }}
        sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1.5, mb: 3 }}
      >
        <Box>
          {embedded ? null : (
            <>
              <Typography
                component="span"
                sx={{
                  display: "block",
                  fontSize: "var(--lh-text-2xs)",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.1em",
                  color: "secondary.dark",
                }}
              >
                {t("teach.gradebook.eyebrow")}
              </Typography>
              <Typography variant="h4">{t("teach.gradebook.title")}</Typography>
            </>
          )}
          <Typography variant="body2" color="text.secondary">
            {t("teach.gradebook.subtitle")}
          </Typography>
        </Box>
        {exportClassId ? (
          <ModernButton
            buttonVariant="secondary"
            {...(canExport
              ? {
                  onClick: handleExport,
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
        ) : null}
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
          basePath={basePath}
          params={paginationParams}
          emptyMessage={t("teach.gradebook.empty")}
          stickyHeader
        />
      </Box>

      {cellLinkBase && students.length > 0 ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>
          {t("teach.hub.gradebook.cellHint")}
        </Typography>
      ) : null}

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
