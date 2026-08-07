"use client";

import { Stack, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import ModernTable from "@/components/ModernTable";
import type { ModernTableColumn } from "@/components/ModernTable";
import ModernChip, { type ChipTone } from "@/components/ModernChip";
import { useTranslation } from "@/contexts/LocaleContext";
import { formatDate } from "@/utils/format";

interface Row {
  id: string;
  name: string;
  email: string;
  role: string | null;
  banned: boolean;
  createdAt: string;
  tier: string;
  isDemo: boolean;
}

function roleTone(role: string | null): ChipTone {
  if (role === "admin") return "son";
  if (role === "teacher") return "brand";
  return "neutral";
}

function tierTone(tier: string): ChipTone {
  if (tier === "ultra") return "son";
  if (tier === "premium") return "brand";
  return "neutral";
}

function normalizeTier(tier: string | null | undefined): "free" | "premium" | "ultra" {
  if (tier === "premium" || tier === "ultra") return tier;
  return "free";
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
  filter = "",
  tier = "",
}: {
  users: Row[];
  page: number;
  total: number;
  pageSize: number;
  q: string;
  role: string;
  status: string;
  filter?: string;
  tier?: string;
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
    ...(tier ? { tier } : {}),
    ...(filter ? { filter } : {}),
  };

  const columns: ModernTableColumn<Row>[] = [
    { key: "name", title: t("admin.users.colName") },
    { key: "email", title: t("admin.users.colEmail") },
    {
      key: "role",
      title: t("admin.users.colRole"),
      renderFn: (row) => (
        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", flexWrap: "wrap" }}>
          <ModernChip tone={roleTone(row.role)} label={roleLabel(row.role)} />
          {row.isDemo ? <ModernChip tone="neutral" label={t("admin.users.demoBadge")} /> : null}
        </Stack>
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
      key: "tier",
      title: t("admin.users.colTier"),
      renderFn: (row) => {
        const tier = normalizeTier(row.tier);
        return <ModernChip tone={tierTone(tier)} label={t(`admin.tiers.${tier}`)} />;
      },
    },
    {
      key: "banned",
      title: t("admin.users.colStatus"),
      renderFn: (row) =>
        row.banned ? (
          <ModernChip tone="warning" label={t("admin.users.banned")} />
        ) : (
          <ModernChip tone="neutral" label={t("admin.users.active")} />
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
      flush
      onRowClick={(u) => router.push(`/admin/users/${u.id}`)}
      emptyMessage={t("admin.users.empty")}
    />
  );
}
