"use client";

import { Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { formatDate } from "@/utils/format";

export type LastEdited = {
  at: string;
  by: { id: string; name: string } | null;
};

/**
 * Hiển thị mốc sửa nội dung lần cuối + tên người sửa (hoặc "bởi bạn", D-476).
 * Dùng `formatDate` theo giờ Việt Nam để không lệch ngày giữa SSR và client.
 */
export default function LastEditedText({
  lastEdited,
  viewerId,
  withTime = false,
}: {
  lastEdited: LastEdited;
  viewerId: string;
  withTime?: boolean;
}) {
  const { t, locale } = useTranslation();
  const date = formatDate(lastEdited.at, locale, withTime ? { withTime: true } : undefined);

  let label: string;
  if (!lastEdited.by) {
    label = t("teach.lastEdited.noActor", { date });
  } else if (lastEdited.by.id === viewerId) {
    label = t("teach.lastEdited.byYou", { date });
  } else {
    label = t("teach.lastEdited.byName", { date, name: lastEdited.by.name });
  }

  return (
    <Typography variant="caption" color="text.secondary" noWrap>
      {label}
    </Typography>
  );
}
