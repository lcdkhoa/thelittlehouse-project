"use client";

import { MenuItem, Stack } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Search + role/status/seat filters for the user list. Drives the URL search
 * params (the server page reads them); changing any control resets to page 1.
 */
export default function UsersToolbar({
  initialQuery,
  initialRole,
  initialStatus,
  initialFilter = "",
}: {
  initialQuery: string;
  initialRole: string;
  initialStatus: string;
  initialFilter?: string;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const [q, setQ] = useState(initialQuery);

  const push = (next: { q?: string; role?: string; status?: string; filter?: string }) => {
    const params = new URLSearchParams();
    const query = next.q ?? q;
    const role = next.role ?? initialRole;
    const status = next.status ?? initialStatus;
    const filter = next.filter ?? initialFilter;
    if (query.trim()) params.set("q", query.trim());
    if (role) params.set("role", role);
    if (status) params.set("status", status);
    if (filter) params.set("filter", filter);
    const qs = params.toString();
    router.push(qs ? `/admin/users?${qs}` : "/admin/users");
  };

  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
      <ModernTextField
        kind="search"
        placeholder={t("admin.users.searchPlaceholder")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onClear={() => {
          setQ("");
          push({ q: "" });
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") push({ q });
        }}
        size="small"
        sx={{ flex: 1 }}
      />
      <ModernTextField
        select
        label={t("admin.users.roleFilter")}
        value={initialRole}
        onChange={(e) => push({ role: e.target.value })}
        size="small"
        sx={{ minWidth: 150 }}
      >
        <MenuItem value="">{t("admin.users.allRoles")}</MenuItem>
        <MenuItem value="admin">{t("admin.roles.admin")}</MenuItem>
        <MenuItem value="teacher">{t("admin.roles.teacher")}</MenuItem>
        <MenuItem value="student">{t("admin.roles.student")}</MenuItem>
      </ModernTextField>
      <ModernTextField
        select
        label={t("admin.users.statusFilter")}
        value={initialStatus}
        onChange={(e) => push({ status: e.target.value })}
        size="small"
        sx={{ minWidth: 150 }}
      >
        <MenuItem value="">{t("admin.users.allStatus")}</MenuItem>
        <MenuItem value="active">{t("admin.users.active")}</MenuItem>
        <MenuItem value="banned">{t("admin.users.banned")}</MenuItem>
      </ModernTextField>
      <ModernTextField
        select
        label={t("admin.users.filterLabel")}
        value={initialFilter}
        onChange={(e) => push({ filter: e.target.value })}
        size="small"
        sx={{ minWidth: 180 }}
      >
        <MenuItem value="">{t("admin.users.allFilters")}</MenuItem>
        <MenuItem value="overSeats">{t("admin.users.overSeats")}</MenuItem>
      </ModernTextField>
    </Stack>
  );
}
