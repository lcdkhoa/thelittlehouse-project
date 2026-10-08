"use client";

import { Box, LinearProgress, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { BookIcon } from "@/components/icons";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPagination from "@/components/ModernPagination";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import { COURSE_PAGE_SIZES } from "@/lib/classroom-pagination";
import { tokens } from "@/styles/color";

export interface CourseCardRow {
  id: string;
  title: string;
  /**
   * Quan hệ của người xem với khóa. `admin` = admin thấy khóa của người khác qua quyền
   * bypass (không chủ, không co-teacher) — KHÔNG được gắn nhãn "Đồng giảng".
   */
  relation: "owner" | "coTeacher" | "admin";
  students: number;
  avgPercent: number;
  pending: number;
  alerts: number;
}

export interface CoursePager {
  page: number;
  pageSize: number;
  /** Tổng số khóa (không phải số dòng của trang này). */
  total: number;
  basePath: string;
  /** Mọi tham số URL hiện có, TRỪ `coursePage` và `coursePageSize`. */
  params: Record<string, string>;
}

const COLUMNS = { xs: "1fr", md: "minmax(0, 1fr) 90px 150px 260px" } as const;

/**
 * Bảng "Các lớp đang dạy" — cửa vào tầng 2, một dòng/khóa (thay lưới thẻ).
 *
 * Dòng bấm được cho tiện chuột; link thật (cho bàn phím / trình đọc màn hình) là tên
 * khóa. Chip "chờ chấm" là một link riêng ⇒ phải chặn nổi bọt, nếu không bấm chip sẽ
 * điều hướng hai lần (vào khóa rồi mới sang tab Bài học).
 */
export default function CourseTable({
  courses,
  pager,
}: {
  courses: CourseCardRow[];
  pager?: CoursePager;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <ModernPanel
      title={t("teach.hub.courses.title")}
      count={(pager?.total ?? courses.length) || undefined}
      bodyPadding={courses.length === 0}
    >
      {courses.length === 0 ? (
        <ModernEmptyState
          icon={<BookIcon size={32} />}
          description={t("teach.hub.courses.empty")}
        />
      ) : (
        <>
          <Box
            sx={{
              display: { xs: "none", md: "grid" },
              gridTemplateColumns: COLUMNS,
              gap: 2,
              px: 2.5,
              py: 1,
              borderBottom: "1px solid",
              borderColor: "divider",
              color: "text.secondary",
              fontSize: "0.75rem",
              fontWeight: 600,
            }}
          >
            <span>{t("teach.hub.courses.colCourse")}</span>
            <span>{t("teach.hub.courses.colStudents")}</span>
            <span>{t("teach.hub.courses.colProgress")}</span>
            <span>{t("teach.hub.courses.colStatus")}</span>
          </Box>
          {courses.map((c) => (
            <Box
              key={c.id}
              onClick={(e) => {
                // Click đi ra từ một link bên trong (tên khóa, chip chờ chấm) thì link tự
                // điều hướng — kể cả Ctrl/⌘-click mở tab mới. Dòng mà push nữa thì tab
                // hiện tại cũng bị kéo đi.
                if ((e.target as HTMLElement).closest("a")) return;
                router.push(`/teach/classroom/${c.id}`);
              }}
              sx={{
                display: "grid",
                gridTemplateColumns: COLUMNS,
                alignItems: "center",
                gap: { xs: 1, md: 2 },
                px: { xs: 2, sm: 2.5 },
                py: 1.5,
                cursor: "pointer",
                borderBottom: "1px solid",
                borderColor: "divider",
                "&:last-of-type": { borderBottom: 0 },
                "&:hover": { backgroundColor: "action.hover" },
                "&:focus-within": { backgroundColor: "action.hover" },
              }}
            >
              <Box
                component={Link}
                href={`/teach/classroom/${c.id}`}
                sx={{
                  minWidth: 0,
                  color: "text.primary",
                  textDecoration: "none",
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  fontSize: "0.98rem",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" },
                }}
              >
                {c.title}
              </Box>
              <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums" }}>
                {c.students}
              </Typography>
              <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                <LinearProgress
                  variant="determinate"
                  value={c.avgPercent}
                  sx={{ flex: 1, height: 6, borderRadius: `${tokens.radius.pill}px` }}
                />
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ minWidth: 34, fontVariantNumeric: "tabular-nums" }}
                >
                  {c.avgPercent}%
                </Typography>
              </Stack>
              <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap", alignItems: "center" }}>
                {c.pending > 0 ? (
                  <Box
                    component={Link}
                    href={`/teach/classroom/${c.id}/lessons?filter=need-grading`}
                    onClick={(e: React.MouseEvent) => e.stopPropagation()}
                    sx={{ textDecoration: "none" }}
                  >
                    <ModernChip
                      size="small"
                      tone="info"
                      label={t("teach.hub.courses.pendingChip", { count: c.pending })}
                    />
                  </Box>
                ) : null}
                {c.alerts > 0 ? (
                  <ModernChip
                    size="small"
                    tone="error"
                    label={t("teach.hub.courses.alertChip", { count: c.alerts })}
                  />
                ) : null}
                {c.pending === 0 && c.alerts === 0 ? (
                  <ModernChip size="small" tone="success" label={t("teach.hub.courses.clear")} />
                ) : null}
                {c.relation === "coTeacher" ? (
                  <ModernChip
                    size="small"
                    tone="neutral"
                    label={t("teach.hub.courses.coTeacher")}
                  />
                ) : null}
                {c.relation === "admin" ? (
                  <ModernChip
                    size="small"
                    tone="neutral"
                    label={t("teach.hub.courses.adminView")}
                  />
                ) : null}
              </Stack>
            </Box>
          ))}
          {pager ? (
            <Box
              sx={{
                px: { xs: 2, sm: 2.5 },
                py: 1.25,
                borderTop: "1px solid",
                borderColor: "divider",
              }}
            >
              <ModernPagination
                page={pager.page}
                pageSize={pager.pageSize}
                total={pager.total}
                basePath={pager.basePath}
                params={pager.params}
                pageParam="coursePage"
                pageSizeParam="coursePageSize"
                pageSizeOptions={COURSE_PAGE_SIZES}
                defaultPageSize={COURSE_PAGE_SIZES[0]}
                // Hai bảng phân trang trên một trang: đừng để Next kéo trang lên, mất chỗ đang đọc.
                scroll={false}
              />
            </Box>
          ) : null}
        </>
      )}
    </ModernPanel>
  );
}
