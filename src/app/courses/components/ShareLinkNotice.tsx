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
 *
 * Đường thoát DUY NHẤT là `/courses`. Cố ý không có link sang `/courses/<slug>`:
 * `canViewOverview` (course-access.ts:46) trả **false** cho DRAFT với mọi người
 * không phải chủ/admin, và với `invalid` thì ta còn không biết slug có thật hay
 * không — cả hai đường đều dẫn thẳng vào 404, tức đúng thứ màn hình này thay thế.
 */
export default function ShareLinkNotice({ kind }: { kind: "invalid" | "draft" }) {
  const { t } = useTranslation();
  // Hai ẩn dụ khác nhau có chủ ý: `invalid` là "hỏng, cần xin link mới" (cảnh
  // báo), `draft` là "chưa tới lúc" (đồng hồ cát). Cả hai đều là icon nhà sẵn có
  // — không vẽ glyph mới cho một màn hình hiếm gặp.
  const Icon = kind === "draft" ? HourglassIcon : AlertCircleIcon;
  return (
    <ShareEntryShell>
      {/* Mốc ổn định cho cổng `npm run test:layout` (D-393): khi secret
          `LAYOUT_PLAYER_URL` mang một token đã hết hiệu lực, khách rơi vào đúng
          màn hình này. Không có mốc thì cổng chỉ báo timeout chung chung sau
          25s và người đọc log phải đi đoán. Bám theo chữ hiển thị thì hỏng ngay
          lần sửa copy đầu tiên, nên phải là `data-testid`. */}
      <Stack
        data-testid="share-link-notice"
        data-kind={kind}
        spacing={2.5}
        sx={{ alignItems: "center", textAlign: "center" }}
      >
        <Icon size={40} sx={{ color: "text.disabled" }} />
        <Stack spacing={1}>
          <Typography variant="h4" sx={{ fontWeight: 800 }}>
            {t(`shareLink.${kind}.heading`)}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t(`shareLink.${kind}.body`)}
          </Typography>
        </Stack>
        <MuiLink component={Link} href="/courses" underline="hover">
          {t("shareLink.backToCourses")}
        </MuiLink>
      </Stack>
    </ShareEntryShell>
  );
}
