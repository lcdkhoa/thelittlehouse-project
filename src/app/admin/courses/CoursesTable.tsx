"use client";

import {
  Box,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import AdminEmptyState from "@/app/admin/components/AdminEmptyState";
import RowActionsMenu, { type RowAction } from "@/app/admin/components/RowActionsMenu";
import TimeMargin, { timeMarginCellSx } from "@/app/admin/components/TimeMargin";
import { adminTableSx } from "@/app/admin/components/table-sx";
import { ExternalLinkIcon, PencilIcon } from "@/components/icons";
import ModernChip from "@/components/ModernChip";
import ModernPagination from "@/components/ModernPagination";
import { useTranslation } from "@/contexts/LocaleContext";

export interface CourseRow {
  id: string;
  slug: string;
  title: string;
  visibility: "DRAFT" | "PRIVATE" | "PUBLIC";
  ownerEmail: string | null;
  updatedAt?: string | null;
}

function CourseTableRow({ course, onRowClick }: { course: CourseRow; onRowClick: () => void }) {
  const { t } = useTranslation();
  const router = useRouter();

  const labelKey =
    course.visibility === "PUBLIC"
      ? "teach.visibility.public"
      : course.visibility === "PRIVATE"
        ? "teach.visibility.private"
        : "teach.visibility.draft";

  const actions: RowAction[] = [
    {
      key: "open",
      label: t("admin.courses.open"),
      icon: <ExternalLinkIcon size={16} />,
      onSelect: () => {
        router.push(`/courses/${course.slug}`);
      },
    },
    {
      key: "edit",
      label: t("admin.courses.edit"),
      icon: <PencilIcon size={16} />,
      onSelect: () => {
        router.push(`/teach/courses/${course.id}`);
      },
    },
  ];

  return (
    <TableRow
      hover
      tabIndex={0}
      onClick={onRowClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onRowClick();
        }
      }}
      sx={{
        cursor: "pointer",
        "&:hover": { bgcolor: "action.hover" },
      }}
    >
      <TableCell sx={{ ...timeMarginCellSx, display: { xs: "none", sm: "table-cell" } }}>
        <TimeMargin at={course.updatedAt ?? null} />
      </TableCell>
      <TableCell>
        <Typography variant="body2" sx={{ fontWeight: 700, color: "text.primary" }}>
          {course.title}
        </Typography>
        {course.ownerEmail ? (
          <Typography
            variant="caption"
            sx={{ display: "block", color: "text.secondary", fontSize: "var(--lh-text-xs)" }}
          >
            {course.ownerEmail}
          </Typography>
        ) : null}
        <Box
          data-testid={`course-time-secondary-${course.id}`}
          sx={{
            display: { xs: "block", sm: "none" },
            color: "text.secondary",
            fontSize: "var(--lh-text-xs)",
            mt: 0.25,
            "& span": { textAlign: "left" },
          }}
        >
          <TimeMargin at={course.updatedAt ?? null} />
        </Box>
      </TableCell>
      <TableCell sx={{ whiteSpace: "nowrap" }}>
        <ModernChip
          tone={
            course.visibility === "PUBLIC"
              ? "success"
              : course.visibility === "PRIVATE"
                ? "info"
                : "neutral"
          }
          label={t(labelKey)}
        />
      </TableCell>
      <TableCell
        align="right"
        onClick={(e) => e.stopPropagation()}
        sx={{ whiteSpace: "nowrap", width: "1%" }}
      >
        <RowActionsMenu
          actions={actions}
          viewHref={`/admin/courses/${course.id}`}
          viewLabel={t("admin.courses.viewDetail")}
          rowLabel={course.title}
        />
      </TableCell>
    </TableRow>
  );
}

export default function CoursesTable({
  courses,
  page,
  total,
  pageSize,
  q,
  visibility = "",
  level = "",
  category = "",
  owner = "",
}: {
  courses: CourseRow[];
  page: number;
  total: number;
  pageSize: number;
  q: string;
  visibility?: string;
  level?: string;
  category?: string;
  owner?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const pageParams: Record<string, string> = {
    ...(q ? { q } : {}),
    ...(visibility ? { visibility } : {}),
    ...(level ? { level } : {}),
    ...(category ? { category } : {}),
    ...(owner ? { owner } : {}),
  };

  const hasFilters = Boolean(q || visibility || level || category || owner);

  if (courses.length === 0) {
    return (
      <AdminEmptyState
        message={t("admin.courses.empty")}
        onClearFilters={hasFilters ? () => router.push("/admin/courses") : undefined}
      />
    );
  }

  return (
    <Box>
      <Box
        sx={{
          border: "1px solid",
          borderColor: "divider",
          borderRadius: "var(--lh-radius-md)",
          overflow: "hidden",
          bgcolor: "background.paper",
        }}
      >
        <TableContainer>
          <Table size="small" sx={adminTableSx}>
            <TableHead>
              <TableRow>
                <TableCell
                  sx={{
                    ...timeMarginCellSx,
                    display: { xs: "none", sm: "table-cell" },
                    fontWeight: 700,
                    fontSize: "var(--lh-text-2xs)",
                    color: "text.secondary",
                    bgcolor: "action.hover",
                    py: 1.25,
                  }}
                >
                  {t("admin.courses.colUpdatedAt")}
                </TableCell>
                <TableCell
                  sx={{
                    fontWeight: 700,
                    fontSize: "var(--lh-text-2xs)",
                    color: "text.secondary",
                    bgcolor: "action.hover",
                    py: 1.25,
                  }}
                >
                  {t("admin.courses.colTitle")}
                </TableCell>
                <TableCell
                  sx={{
                    fontWeight: 700,
                    fontSize: "var(--lh-text-2xs)",
                    color: "text.secondary",
                    bgcolor: "action.hover",
                    whiteSpace: "nowrap",
                    py: 1.25,
                  }}
                >
                  {t("admin.courses.colVisibility")}
                </TableCell>
                <TableCell
                  align="right"
                  sx={{
                    fontWeight: 700,
                    fontSize: "var(--lh-text-2xs)",
                    color: "text.secondary",
                    bgcolor: "action.hover",
                    py: 1.25,
                    width: "1%",
                  }}
                />
              </TableRow>
            </TableHead>
            <TableBody>
              {courses.map((c) => (
                <CourseTableRow
                  key={c.id}
                  course={c}
                  onRowClick={() => router.push(`/admin/courses/${c.id}`)}
                />
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Box>

      <Box sx={{ mt: 1.5 }}>
        <ModernPagination
          page={page}
          total={total}
          pageSize={pageSize}
          basePath="/admin/courses"
          params={pageParams}
        />
      </Box>
    </Box>
  );
}
