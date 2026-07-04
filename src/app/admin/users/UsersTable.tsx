"use client";

import { Chip, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import ModernTable from "@/components/ModernTable";
import type { ModernTableColumn } from "@/components/ModernTable";
import { useTranslation } from "@/contexts/LocaleContext";
import { formatDate } from "@/utils/format";

interface Row {
  id: string;
  name: string;
  email: string;
  role: string | null;
  banned: boolean;
  createdAt: string;
}

function roleColor(role: string | null): "default" | "error" | "info" {
  if (role === "admin") return "error";
  if (role === "teacher") return "info";
  return "default";
}

/**
 * User table + pager. Client component because rows/pager use `component={Link}`,
 * which RSC can't pass to a MUI client component (see Decision Log D-19). The
 * server page does the data fetch and hands plain, serializable props here.
 */
export default function UsersTable({
  users,
  page,
  total,
  pageSize,
  q,
  role,
  status,
}: {
  users: Row[];
  page: number;
  total: number;
  pageSize: number;
  q: string;
  role: string;
  status: string;
}) {
  const { t, locale } = useTranslation();
  const router = useRouter();

  const roleLabel = (r: string | null) =>
    r === "admin"
      ? t("admin.roles.admin")
      : r === "teacher"
        ? t("admin.roles.teacher")
        : t("admin.roles.student");

  const pageParams: Record<string, string> = {
    ...(q ? { q } : {}),
    ...(role ? { role } : {}),
    ...(status ? { status } : {}),
  };

  const columns: ModernTableColumn<Row>[] = [
    { key: "name", title: t("admin.users.colName") },
    { key: "email", title: t("admin.users.colEmail") },
    {
      key: "role",
      title: t("admin.users.colRole"),
      renderFn: (row) => (
        <Chip size="small" color={roleColor(row.role)} label={roleLabel(row.role)} />
      ),
    },
    {
      key: "createdAt",
      title: t("admin.users.colCreatedAt"),
      renderFn: (row) => (
        <Typography variant="body2" sx={{ fontSize: "0.85rem", color: "text.secondary" }}>
          {formatDate(row.createdAt, locale, { withTime: true })}
        </Typography>
      ),
    },
    {
      key: "banned",
      title: t("admin.users.colStatus"),
      renderFn: (row) =>
        row.banned ? (
          <Chip size="small" color="warning" label={t("admin.users.banned")} />
        ) : (
          <Chip size="small" variant="outlined" label={t("admin.users.active")} />
        ),
    },
  ];

  return (
    <ModernTable
      columns={columns}
      data={users}
      rowKey="id"
      page={page}
      total={total}
      pageSize={pageSize}
      basePath="/admin/users"
      params={pageParams}
      onRowClick={(u) => router.push(`/admin/users/${u.id}`)}
      emptyMessage={t("admin.users.empty")}
    />
  );
}
