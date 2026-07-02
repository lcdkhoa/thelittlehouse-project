"use client";

import { Stack } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";

export default function CoursesToolbar({ initialQuery }: { initialQuery: string }) {
  const router = useRouter();
  const { t } = useTranslation();
  const [q, setQ] = useState(initialQuery);

  const push = (query: string) => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    const qs = params.toString();
    router.push(qs ? `/admin/courses?${qs}` : "/admin/courses");
  };

  return (
    <Stack direction="row" spacing={1.5} sx={{ mb: 2 }}>
      <ModernTextField
        kind="search"
        placeholder={t("admin.courses.searchPlaceholder")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onClear={() => {
          setQ("");
          push("");
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") push(q);
        }}
        size="small"
        sx={{ flex: 1 }}
      />
    </Stack>
  );
}
