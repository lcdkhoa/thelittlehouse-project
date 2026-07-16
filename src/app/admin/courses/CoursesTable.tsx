"use client";

import { Stack } from "@mui/material";
import Link from "next/link";
import ModernTable from "@/components/ModernTable";
import type { ModernTableColumn } from "@/components/ModernTable";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import { ExternalLinkIcon, ChartBarIcon, PencilIcon } from "@/components/icons";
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
        <ModernChip
          tone={row.visibility === "PUBLIC" ? "success" : "info"}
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
      align: "center",
      renderFn: (row) => (
        <Stack direction="row" spacing={0.5} sx={{ justifyContent: "center" }}>
          <ModernButton
            buttonVariant="ghost"
            component={Link}
            href={`/courses/${row.slug}`}
            size="small"
            title={t("admin.courses.open")}
            sx={{ minWidth: 0, px: 1 }}
          >
            <ExternalLinkIcon size={17} />
          </ModernButton>
          <ModernButton
            buttonVariant="ghost"
            component={Link}
            href={`/admin/courses/${row.id}`}
            size="small"
            title={t("admin.courses.progress")}
            sx={{ minWidth: 0, px: 1 }}
          >
            <ChartBarIcon size={17} />
          </ModernButton>
          <ModernButton
            buttonVariant="ghost"
            component={Link}
            href={`/teach/courses/${row.id}`}
            size="small"
            title={t("admin.courses.edit")}
            sx={{ minWidth: 0, px: 1 }}
          >
            <PencilIcon size={17} />
          </ModernButton>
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
      flush
      emptyMessage={t("admin.courses.empty")}
    />
  );
}
