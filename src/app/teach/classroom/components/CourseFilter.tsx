"use client";

import { MenuItem } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Lọc hàng đợi theo một lớp. URL-driven như mọi bộ lọc khác trong app
 * (`StudentsToolbar` là khuôn) — server page đọc `?course=`.
 */
export default function CourseFilter({
  courses,
  current,
}: {
  courses: { id: string; title: string }[];
  current: string;
}) {
  const router = useRouter();
  const { t } = useTranslation();

  return (
    <ModernTextField
      select
      label={t("teach.hub.filterByCourse")}
      value={current}
      onChange={(e) =>
        router.push(
          e.target.value === "all"
            ? "/teach/classroom"
            : `/teach/classroom?course=${e.target.value}`,
        )
      }
      size="small"
      sx={{ minWidth: 220 }}
    >
      <MenuItem value="all">{t("teach.hub.allCourses")}</MenuItem>
      {courses.map((c) => (
        <MenuItem key={c.id} value={c.id}>
          {c.title}
        </MenuItem>
      ))}
    </ModernTextField>
  );
}
