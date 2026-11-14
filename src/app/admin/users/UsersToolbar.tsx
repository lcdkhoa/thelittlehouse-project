"use client";

import { Box } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernButton from "@/components/ModernButton";
import ModernFilter, { type FilterGroup } from "@/components/ModernFilter";
import ModernSearchBar from "@/components/ModernSearchBar";
import { UserPlusIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { parseFilters, serializeFilters, type FilterValues } from "@/lib/filter-params";
import ActiveFilterChips from "../components/ActiveFilterChips";
import CreateDemoAccountsDialog from "./CreateDemoAccountsDialog";

export { default as CreateDemoAccountsDialog } from "./CreateDemoAccountsDialog";

export function CreateDemoAccountsButton() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const label = t("admin.demoAccounts.openButton");
  return (
    <>
      <ModernButton
        buttonVariant="primary"
        size="small"
        onClick={() => setOpen(true)}
        aria-label={label}
        startIcon={<UserPlusIcon size={16} />}
      >
        <Box
          component="span"
          className="lh-admin-btn-label"
          sx={{ display: { xs: "none", sm: "inline" } }}
        >
          {label}
        </Box>
      </ModernButton>
      <CreateDemoAccountsDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/**
 * Tìm kiếm + bộ lọc cho danh sách người dùng. Đẩy trạng thái lên URL search
 * param (trang là server component, nó đọc param rồi render lại) — KHÔNG giữ
 * state danh sách ở client. Đổi bất kỳ thứ gì cũng nhảy về trang 1.
 *
 * `filter` (bộ lọc ghế) cố ý là nhóm "single": `overSeats` không phải một cột
 * mà là tập tính bằng `listOverSeatOwnerIds()` và phải chạy TRƯỚC khi phân
 * trang, nên nó đi đường xử lý riêng trong page.tsx.
 */
export default function UsersToolbar({
  initialQuery,
  initialRole,
  initialStatus,
  initialFilter = "",
  initialTier = "",
  showDemoButton = true,
}: {
  initialQuery: string;
  initialRole: string;
  initialStatus: string;
  initialFilter?: string;
  /** CSV of plan tiers from the URL (`free,premium`). */
  initialTier?: string;
  showDemoButton?: boolean;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const [q, setQ] = useState(initialQuery);
  const [demoDialogOpen, setDemoDialogOpen] = useState(false);

  const config: FilterGroup[] = [
    {
      name: "role",
      label: t("admin.users.roleFilter"),
      type: "multiselect",
      closedSet: true,
      options: [
        { value: "admin", label: t("admin.roles.admin") },
        { value: "teacher", label: t("admin.roles.teacher") },
        { value: "student", label: t("admin.roles.student") },
      ],
    },
    {
      name: "status",
      label: t("admin.users.statusFilter"),
      type: "multiselect",
      closedSet: true,
      options: [
        { value: "active", label: t("admin.users.active") },
        { value: "banned", label: t("admin.users.banned") },
      ],
    },
    {
      name: "tier",
      label: t("admin.users.tierFilter"),
      type: "multiselect",
      closedSet: true,
      options: [
        { value: "free", label: t("admin.users.tiers.free") },
        { value: "premium", label: t("admin.users.tiers.premium") },
        { value: "ultra", label: t("admin.users.tiers.ultra") },
      ],
    },
    {
      name: "filter",
      label: t("admin.users.filterLabel"),
      type: "single",
      closedSet: true,
      options: [
        { value: "overSeats", label: t("admin.users.overSeats") },
        { value: "demoOnly", label: t("admin.users.demoOnly") },
      ],
    },
  ];

  const applied = parseFilters(
    {
      role: initialRole,
      status: initialStatus,
      filter: initialFilter,
      tier: initialTier,
    },
    config,
  );

  const navigate = (nextQuery: string, nextFilters: FilterValues) => {
    const params = new URLSearchParams();
    if (nextQuery.trim()) params.set("q", nextQuery.trim());
    for (const [key, val] of Object.entries(serializeFilters(nextFilters, config))) {
      params.set(key, val);
    }
    const qs = params.toString();
    router.push(qs ? `/admin/users?${qs}` : "/admin/users");
  };

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: { xs: "column", sm: "row" },
        alignItems: { xs: "stretch", sm: "center" },
        gap: 1.5,
      }}
    >
      <ModernSearchBar
        id="admin-users-search"
        aria-label={t("admin.users.searchPlaceholder")}
        placeholder={t("admin.users.searchPlaceholder")}
        value={q}
        onChange={setQ}
        onClear={() => {
          setQ("");
          navigate("", applied);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") navigate(q, applied);
        }}
      />
      <ModernFilter config={config} value={applied} onApply={(next) => navigate(q, next)} />
      <ActiveFilterChips config={config} value={applied} onApply={(next) => navigate(q, next)} />
      {showDemoButton ? (
        <>
          <ModernButton
            buttonVariant="secondary"
            size="small"
            onClick={() => setDemoDialogOpen(true)}
            sx={{ ml: { sm: "auto" } }}
            startIcon={<UserPlusIcon size={16} />}
          >
            {t("admin.demoAccounts.openButton")}
          </ModernButton>
          <CreateDemoAccountsDialog
            open={demoDialogOpen}
            onClose={() => setDemoDialogOpen(false)}
          />
        </>
      ) : null}
    </Box>
  );
}
