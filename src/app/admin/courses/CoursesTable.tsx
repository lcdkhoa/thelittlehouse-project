"use client";

import { Button, Chip, Stack } from "@mui/material";
import Link from "next/link";
import ModernTable from "@/components/ModernTable";
import type { ModernTableColumn } from "@/components/ModernTable";
import { useTranslation } from "@/contexts/LocaleContext";

interface Row {
  id: string;
  slug: string;
  title: string;
  visibility: "DRAFT" | "PRIVATE" | "PUBLIC";
  ownerEmail: string | null;
}

export default function CoursesTable({
  courses,
  page,
  total,
  pageSize,
  q,
}: {
  courses: Row[];
  page: number;
  total: number;
  pageSize: number;
  q: string;
}) {
  const { t } = useTranslation();

  const columns: ModernTableColumn<Row>[] = [
    { key: "title", title: t("admin.courses.colTitle") },
    { key: "ownerEmail", title: t("admin.courses.colOwner") },
    {
      key: "visibility",
      title: t("admin.courses.colVisibility"),
      renderFn: (row) => (
        <Chip
          size="small"
          color={row.visibility === "PUBLIC" ? "success" : "info"}
          label={
            row.visibility === "PUBLIC"
              ? t("teach.visibility.public")
              : t("teach.visibility.private")
          }
        />
      ),
    },
    {
      key: "actions",
      title: "",
      align: "right",
      renderFn: (row) => (
        <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
          <Button component={Link} href={`/courses/${row.slug}`} size="small">
            {t("admin.courses.open")}
          </Button>
          <Button component={Link} href={`/admin/courses/${row.id}`} size="small">
            {t("admin.courses.progress")}
          </Button>
          <Button component={Link} href={`/teach/courses/${row.id}`} size="small">
            {t("admin.courses.edit")}
          </Button>
        </Stack>
      ),
    },
  ];

  return (
    <ModernTable
      columns={columns}
      data={courses}
      rowKey="id"
      page={page}
      total={total}
      pageSize={pageSize}
      basePath="/admin/courses"
      params={{ q }}
      emptyMessage={t("admin.courses.empty")}
    />
  );
}
