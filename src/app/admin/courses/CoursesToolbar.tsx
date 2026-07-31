"use client";

import { Stack } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernFilter, { type FilterGroup } from "@/components/ModernFilter";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { parseFilters, serializeFilters, type FilterValues } from "@/lib/filter-params";
import { resolveLocale, type LocalizedString } from "@/utils/resolve-locale";

/**
 * Tìm kiếm + lọc danh sách khoá học admin. Đẩy trạng thái lên URL (trang là
 * server component). Nhóm Hiển thị chỉ PRIVATE/PUBLIC — trang cố ý không quản
 * lý bản nháp (D-42); resolve category name ở client để đổi locale cập nhật nhãn.
 */
export default function CoursesToolbar({
  initialQuery,
  initialVisibility = "",
  initialLevel = "",
  initialCategory = "",
  initialOwner = "",
  categories,
  owners,
}: {
  initialQuery: string;
  initialVisibility?: string;
  initialLevel?: string;
  initialCategory?: string;
  initialOwner?: string;
  categories: { id: string; name: LocalizedString | string }[];
  owners: { id: string; name: string | null; email: string }[];
}) {
  const router = useRouter();
  const { t, locale } = useTranslation();
  const [q, setQ] = useState(initialQuery);

  const config: FilterGroup[] = [
    {
      name: "visibility",
      label: t("admin.courses.visibilityFilter"),
      type: "multiselect",
      options: [
        { value: "PRIVATE", label: t("teach.visibility.private") },
        { value: "PUBLIC", label: t("teach.visibility.public") },
      ],
    },
    {
      name: "level",
      label: t("admin.courses.levelFilter"),
      type: "multiselect",
      options: (["TIEU_HOC", "THCS", "THPT", "DAI_HOC", "NGUOI_DI_LAM", "MOI_CAP"] as const).map(
        (l) => ({ value: l, label: t(`courses.index.levels.${l}`) }),
      ),
    },
    {
      name: "category",
      label: t("admin.courses.categoryFilter"),
      type: "multiselect",
      searchable: true,
      options: categories.map((c) => ({
        value: c.id,
        label: resolveLocale(c.name, locale) || c.id,
      })),
    },
    {
      name: "owner",
      label: t("admin.courses.ownerFilter"),
      type: "multiselect",
      searchable: true,
      options: owners.map((o) => ({
        value: o.id,
        label: o.name?.trim() || o.email,
      })),
    },
  ];

  const applied = parseFilters(
    {
      visibility: initialVisibility,
      level: initialLevel,
      category: initialCategory,
      owner: initialOwner,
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
    router.push(qs ? `/admin/courses?${qs}` : "/admin/courses");
  };

  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: "center" }}>
      <ModernTextField
        kind="search"
        placeholder={t("admin.courses.searchPlaceholder")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onClear={() => {
          setQ("");
          navigate("", applied);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") navigate(q, applied);
        }}
        size="small"
        sx={{ flex: 1, width: "100%" }}
      />
      <ModernFilter config={config} value={applied} onApply={(next) => navigate(q, next)} />
    </Stack>
  );
}
