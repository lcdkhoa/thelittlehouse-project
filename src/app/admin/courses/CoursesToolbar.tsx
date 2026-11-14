"use client";

import { Box } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernFilter, { type FilterGroup } from "@/components/ModernFilter";
import ModernSearchBar from "@/components/ModernSearchBar";
import { useTranslation } from "@/contexts/LocaleContext";
import { parseFilters, serializeFilters, type FilterValues } from "@/lib/filter-params";
import { COURSE_LEVELS } from "@/lib/validation";
import { resolveLocale, type LocalizedString } from "@/utils/resolve-locale";
import ActiveFilterChips from "../components/ActiveFilterChips";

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
  initialPageSize = "",
  categories,
  owners,
}: {
  initialQuery: string;
  initialVisibility?: string;
  initialLevel?: string;
  initialCategory?: string;
  initialOwner?: string;
  /** `?pageSize=` hiện tại, để đổi filter không reset số dòng/trang về mặc định. */
  initialPageSize?: string;
  categories: { id: string; name: LocalizedString | string }[];
  owners: { id: string; name: string | null; email: string }[];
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
      options: [
        { value: "PRIVATE", label: t("teach.visibility.private") },
        { value: "PUBLIC", label: t("teach.visibility.public") },
      ],
    },
    {
      name: "level",
      label: t("filter.groups.level"),
      type: "multiselect",
      closedSet: true,
      // COURSE_LEVELS là nguồn duy nhất (khớp enum Prisma) — đừng chép tay lại.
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
    {
      name: "owner",
      label: t("admin.courses.ownerFilter"),
      type: "multiselect",
      searchable: true,
      options: owners.map((o) => ({
        value: o.id,
        label: o.name?.trim() || o.email,
        // Nhãn là tên hiển thị, nên không có searchText thì một giáo viên đã có
        // tên sẽ không tìm được bằng email — đúng thứ admin gõ để tìm người.
        searchText: o.email,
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
    // `page` cố ý KHÔNG mang sang (đổi filter phải về trang 1), nhưng `pageSize`
    // là lựa chọn hiển thị của người dùng — mất nó là số dòng/trang tự reset.
    if (initialPageSize) params.set("pageSize", initialPageSize);
    const qs = params.toString();
    router.push(qs ? `/admin/courses?${qs}` : "/admin/courses");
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
        id="admin-courses-search"
        aria-label={t("admin.courses.searchPlaceholder")}
        placeholder={t("admin.courses.searchPlaceholder")}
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
    </Box>
  );
}
