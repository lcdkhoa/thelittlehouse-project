"use client";

import { Stack } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernFilter, { type FilterGroup } from "@/components/ModernFilter";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { parseFilters, serializeFilters, type FilterValues } from "@/lib/filter-params";
import { COURSE_LEVELS, VISIBILITY } from "@/lib/validation";
import { resolveLocale, type LocalizedString } from "@/utils/resolve-locale";

const VISIBILITY_LABEL_KEY = {
  DRAFT: "teach.visibility.draft",
  PRIVATE: "teach.visibility.private",
  PUBLIC: "teach.visibility.public",
} as const;

/**
 * Tìm kiếm + lọc danh sách khoá của giáo viên trên `/teach`.
 *
 * Thay `<form action="/teach" method="GET">` cũ: form thuần không gắn được
 * popup lọc (client state), nên toolbar đẩy URL param — trang vẫn là server
 * component và vẫn đọc param. Không có nhóm "Chủ sở hữu": server đã ràng buộc
 * khoá của chính giáo viên / co-teacher ACCEPTED.
 */
export default function TeachCoursesToolbar({
  initialQuery,
  initialVisibility = "",
  initialLevel = "",
  initialCategory = "",
  categories,
}: {
  initialQuery: string;
  initialVisibility?: string;
  initialLevel?: string;
  initialCategory?: string;
  categories: { id: string; name: LocalizedString | string }[];
}) {
  const router = useRouter();
  const { t, locale } = useTranslation();
  const [q, setQ] = useState(initialQuery);

  const config: FilterGroup[] = [
    {
      name: "visibility",
      label: t("filter.groups.visibility"),
      type: "multiselect",
      closedSet: true,
      // VISIBILITY / COURSE_LEVELS là nguồn duy nhất (khớp enum Prisma), và cũng
      // chính là tập mà `build-where` lọc theo — hai bên phải không lệch nhau.
      options: VISIBILITY.map((v) => ({ value: v, label: t(VISIBILITY_LABEL_KEY[v]) })),
    },
    {
      name: "level",
      label: t("filter.groups.level"),
      type: "multiselect",
      closedSet: true,
      options: COURSE_LEVELS.map((l) => ({ value: l, label: t(`courses.index.levels.${l}`) })),
    },
    {
      name: "category",
      label: t("filter.groups.category"),
      type: "multiselect",
      searchable: true,
      options: categories.map((c) => ({
        value: c.id,
        label: resolveLocale(c.name, locale) || c.id,
      })),
    },
  ];

  const applied = parseFilters(
    {
      visibility: initialVisibility,
      level: initialLevel,
      category: initialCategory,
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
    // Do not carry `page` — changing filters must return to page 1.
    router.push(qs ? `/teach?${qs}` : "/teach");
  };

  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: "center" }}>
      <ModernTextField
        kind="search"
        aria-label={t("teach.dashboard.searchPlaceholder")}
        placeholder={t("teach.dashboard.searchPlaceholder")}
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
        sx={{ flex: 1, width: "100%", maxWidth: 420 }}
      />
      <ModernFilter config={config} value={applied} onApply={(next) => navigate(q, next)} />
    </Stack>
  );
}
