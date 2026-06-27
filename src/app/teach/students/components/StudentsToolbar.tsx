"use client";

import { MenuItem, Stack } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Search + course filter for the student roster. Drives the URL search params
 * (the server page reads them); changing any control resets to page 1 (the page
 * param is simply dropped). Mirrors admin's UsersToolbar — the server-side
 * search/filter standard (docs/design_philosophy.md §7.2).
 */
export default function StudentsToolbar({
  initialQuery,
  initialCourse,
  courses,
}: {
  initialQuery: string;
  initialCourse: string;
  courses: { id: string; title: string }[];
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const [q, setQ] = useState(initialQuery);

  const push = (next: { q?: string; course?: string }) => {
    const params = new URLSearchParams();
    const query = next.q ?? q;
    const course = next.course ?? initialCourse;
    if (query.trim()) params.set("q", query.trim());
    if (course && course !== "all") params.set("course", course);
    const qs = params.toString();
    router.push(qs ? `/teach/students?${qs}` : "/teach/students");
  };

  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mb: 2 }}>
      <ModernTextField
        kind="search"
        placeholder={t("teach.students.searchPlaceholder")}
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
        label={t("teach.students.filterCourse")}
        value={initialCourse || "all"}
        onChange={(e) => push({ course: e.target.value })}
        size="small"
        sx={{ minWidth: 200 }}
      >
        <MenuItem value="all">{t("teach.students.allCourses")}</MenuItem>
        {courses.map((c) => (
          <MenuItem key={c.id} value={c.id}>
            {c.title}
          </MenuItem>
        ))}
      </ModernTextField>
    </Stack>
  );
}
