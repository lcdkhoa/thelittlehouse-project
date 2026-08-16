"use client";

import { Link as MuiLink, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { AlertCircleIcon, HourglassIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import ShareEntryShell from "./ShareEntryShell";

/**
 * Màn hình giải thích thay cho 404 khi một link chia sẻ không dùng được
 * (2026-08-16). Trước đây `learn/page.tsx` gọi `notFound()`, nên người cầm một
 * link thật nhưng đã hết hiệu lực đọc được đúng một câu: "trang không tồn tại".
 *
 * Hai ca, hai câu khác nhau:
 * - `invalid` — token sai / đã tắt / đã xoay vòng / slug không tồn tại. Bốn ca
 *   này CỐ Ý không phân biệt: phân biệt là làm lộ sự tồn tại của khoá. Vì vậy
 *   cũng KHÔNG có nút sang trang giới thiệu — slug có thể không có thật.
 * - `draft` — khoá có thật, token đúng, nhưng chưa xuất bản. `canViewContent`
 *   trả false cho DRAFT kể cả khi đã ghi danh (course-access.ts:78), nên ghi
 *   danh không cứu được gì (luật L3, plan 2026-08-16).
 */
export default function ShareLinkNotice({
  kind,
  slug,
}: {
  kind: "invalid" | "draft";
  slug: string;
}) {
  const { t } = useTranslation();
  // Hai ẩn dụ khác nhau có chủ ý: `invalid` là "hỏng, cần xin link mới" (cảnh
  // báo), `draft` là "chưa tới lúc" (đồng hồ cát). Cả hai đều là icon nhà sẵn có
  // — không vẽ glyph mới cho một màn hình hiếm gặp.
  const Icon = kind === "draft" ? HourglassIcon : AlertCircleIcon;
  return (
    <ShareEntryShell>
      <Stack spacing={2.5} sx={{ alignItems: "center", textAlign: "center" }}>
        <Icon size={40} sx={{ color: "text.disabled" }} />
        <Stack spacing={1}>
          <Typography variant="h4" sx={{ fontWeight: 800 }}>
            {t(`shareLink.${kind}.heading`)}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t(`shareLink.${kind}.body`)}
          </Typography>
        </Stack>
        <Stack spacing={1} sx={{ alignItems: "center" }}>
          {kind === "draft" ? (
            <MuiLink component={Link} href={`/courses/${slug}`} underline="hover">
              {t("shareLink.claim.overview")}
            </MuiLink>
          ) : null}
          <MuiLink component={Link} href="/courses" underline="hover">
            {t("shareLink.backToCourses")}
          </MuiLink>
        </Stack>
      </Stack>
    </ShareEntryShell>
  );
}
