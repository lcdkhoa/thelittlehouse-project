"use client";

import { Stack, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import HubLinkButton from "./HubLinkButton";

/**
 * Hiện khi hub đang lọc theo `?course=` (link cũ từ redirect `/teach/students`). Bộ chọn
 * khóa đã bỏ khỏi UI, nên phải có chỗ NHÌN THẤY bộ lọc và gỡ nó — nếu không giáo viên bị
 * kẹt trong một view đã lọc mà không biết.
 */
export default function HubScopeNotice({ courseTitle }: { courseTitle: string }) {
  const { t } = useTranslation();
  return (
    <Stack direction="row" sx={{ alignItems: "center", gap: 1.5, flexWrap: "wrap", mb: 2 }}>
      <Typography variant="body2" color="text.secondary">
        {t("teach.hub.scope.filtered", { course: courseTitle })}
      </Typography>
      <HubLinkButton href="/teach/classroom" buttonVariant="ghost" size="small">
        {t("teach.hub.scope.clear")}
      </HubLinkButton>
    </Stack>
  );
}
