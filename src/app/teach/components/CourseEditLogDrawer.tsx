"use client";

import { Box, Stack, Typography } from "@mui/material";
import type { CourseEditAction, CourseEditTarget } from "@prisma/client";
import { useEffect, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernFormDrawer from "@/components/ModernFormDrawer";
import ModernPagination from "@/components/ModernPagination";
import ModernTable, { type ModernTableColumn } from "@/components/ModernTable";
import { ClockIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { getMessages } from "@/i18n";
import type { CourseEditLogItem } from "@/lib/course-edit-log";
import { serverErrorMessage } from "@/lib/resolve-field-error";
import { formatDate } from "@/utils/format";

type EditLogPage = {
  items: CourseEditLogItem[];
  total: number;
  page: number;
  pageSize: number;
};

const ACTION_KEYS: Record<CourseEditAction, string> = {
  CREATE: "teach.editLog.action.CREATE",
  UPDATE: "teach.editLog.action.UPDATE",
  DELETE: "teach.editLog.action.DELETE",
  REORDER: "teach.editLog.action.REORDER",
  IMPORT: "teach.editLog.action.IMPORT",
  RESTORE: "teach.editLog.action.RESTORE",
};

const TARGET_KEYS: Record<CourseEditTarget, string> = {
  COURSE: "teach.editLog.target.COURSE",
  MODULE: "teach.editLog.target.MODULE",
  SECTION: "teach.editLog.target.SECTION",
  LESSON: "teach.editLog.target.LESSON",
  LESSON_BODY: "teach.editLog.target.LESSON_BODY",
  QUIZ: "teach.editLog.target.QUIZ",
  ASSIGNMENT: "teach.editLog.target.ASSIGNMENT",
  ATTACHMENT: "teach.editLog.target.ATTACHMENT",
};

/**
 * Drawer "Lịch sử chỉnh sửa" của khoá học (chỉ chủ khoá + admin, D-476).
 * Tải phân trang từ `GET /api/courses/[id]/edit-log?page=N`, mỗi trang 20 dòng.
 */
export default function CourseEditLogDrawer({
  courseId,
  open,
  onClose,
}: {
  courseId: string;
  open: boolean;
  onClose: () => void;
}) {
  const { t, locale } = useTranslation();
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<EditLogPage>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 20,
  });

  useEffect(() => {
    if (!open) {
      setPage(1);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/courses/${courseId}/edit-log?page=${page}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          throw new Error(json?.error ?? t("teach.common.requestFailed"));
        }
        if (!cancelled) {
          setData(json.data as EditLogPage);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError(serverErrorMessage(t, e, t("teach.common.genericError")));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [courseId, open, page, t]);

  const fieldCatalog = getMessages(locale).teach.editLog.fields as Record<string, string>;
  const formatFields = (fields: string[]): string => {
    if (fields.length === 0) return "—";
    return fields
      .map((name) => (Object.hasOwn(fieldCatalog, name) ? fieldCatalog[name] : name))
      .join(", ");
  };

  const columns: ModernTableColumn<CourseEditLogItem>[] = [
    {
      key: "at",
      title: t("teach.editLog.col.time"),
      width: "180px",
      renderFn: (row) => {
        const to = formatDate(row.at, locale, { withTime: true });
        if (row.count > 1) {
          const from = formatDate(row.firstAt, locale, { withTime: true });
          return (
            <Typography variant="caption">
              {t("teach.editLog.timesRange", { n: row.count, from, to })}
            </Typography>
          );
        }
        return <Typography variant="caption">{to}</Typography>;
      },
    },
    {
      key: "actor",
      title: t("teach.editLog.col.actor"),
      renderFn: (row) => (
        <Box>
          <Typography variant="body2">
            {row.actor ? row.actor.name : t("teach.editLog.deletedAccount")}
          </Typography>
          {row.impersonated ? (
            <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
              {row.impersonator
                ? `${t("teach.editLog.impersonated")} — ${row.impersonator.name}`
                : t("teach.editLog.impersonated")}
            </Typography>
          ) : null}
        </Box>
      ),
    },
    {
      key: "action",
      title: t("teach.editLog.col.action"),
      renderFn: (row) => (
        <Typography variant="body2">
          {`${t(ACTION_KEYS[row.action])} · ${t(TARGET_KEYS[row.targetType])}`}
        </Typography>
      ),
    },
    {
      key: "targetLabel",
      title: t("teach.editLog.col.target"),
      renderFn: (row) => <Typography variant="body2">{row.targetLabel || "—"}</Typography>,
    },
    {
      key: "fields",
      title: t("teach.editLog.col.fields"),
      renderFn: (row) => (
        <Typography variant="caption" color="text.secondary">
          {formatFields(row.fields)}
        </Typography>
      ),
    },
  ];

  return (
    <ModernFormDrawer
      open={open}
      onClose={onClose}
      width={840}
      title={t("teach.editLog.title")}
      footer={
        <Stack direction="row" sx={{ justifyContent: "flex-end" }}>
          <ModernButton buttonVariant="ghost" onClick={onClose}>
            {t("common.close")}
          </ModernButton>
        </Stack>
      }
    >
      <Stack spacing={2}>
        {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}

        {!loading && !error && data.items.length === 0 ? (
          <ModernEmptyState icon={<ClockIcon size={28} />} description={t("teach.editLog.empty")} />
        ) : (
          <>
            <ModernTable
              columns={columns}
              data={data.items}
              rowKey="id"
              paginated={false}
              loading={loading}
            />
            <ModernPagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              onPageChange={(nextPage) => setPage(nextPage)}
            />
          </>
        )}
      </Stack>
    </ModernFormDrawer>
  );
}
