"use client";

import { Link as MuiLink, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";
import ShareEntryShell from "./ShareEntryShell";

/**
 * Cổng ghi danh cho người ĐÃ ĐĂNG NHẬP đến từ một link chia sẻ (2026-08-16).
 *
 * Vì sao phải ghi danh chứ không chỉ "cho xem": với khoá PRIVATE,
 * `getLessonGate` (`src/lib/course-access.ts:323`) chặn mọi API GHI của người
 * chưa ghi danh — tiến độ, quiz, nộp bài, ghi chú đều 403. Cho xem chay nghĩa là
 * học xong mất sạch, tệ hơn cả màn hình 404 mà cổng này thay thế (luật L1, plan
 * 2026-08-16).
 *
 * Ghi danh rơi vào lớp OPEN của khoá ⇒ **0 ghế, miễn phí** (xem chú thích ở
 * `api/courses/[id]/enroll/route.ts`), nên đường này không đụng gì tới thương mại.
 */

export default function ShareClaimGate({
  courseId,
  shareToken,
}: {
  courseId: string;
  shareToken: string;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Vào player. `refresh()` là đủ: server render lại và lần này thấy đã ghi danh. */
  const enter = () => router.refresh();

  const enroll = async () => {
    if (busy) return; // chốt chống double-click: hai lần bấm = hai vòng request
    setBusy(true);
    setError(null);
    try {
      // Mã hoá dù token sinh ra là hex thuần (`randomBytes(9).toString("hex")`):
      // giá trị đi vào đây từ query string nên về nguyên tắc là dữ liệu ngoài.
      const res = await fetch(
        `/api/courses/${courseId}/enroll?share=${encodeURIComponent(shareToken)}`,
        { method: "POST" },
      );
      // Envelope của repo là { success, data } — HTTP 200 kèm success:false vẫn là
      // lỗi, nên phải soi cả hai chứ không chỉ `res.ok`.
      const json = (await res.json().catch(() => ({}))) as { success?: boolean };
      if (!res.ok || json.success === false) throw new Error("enroll failed");

      enter();
    } catch {
      // Tầng 2 (banner trong thẻ): lỗi này thuộc cả màn hình, không thuộc ô nào.
      // KHÔNG disable nút — nút mờ giấu mất chỗ sai (D-317→324).
      setError(t("shareLink.claim.failed"));
      setBusy(false);
    }
  };

  return (
    <ShareEntryShell>
      <Stack spacing={2.5}>
        <Stack spacing={1} sx={{ alignItems: "center", textAlign: "center" }}>
          <Typography variant="h4" sx={{ fontWeight: 800 }}>
            {t("shareLink.claim.heading")}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t("shareLink.claim.body")}
          </Typography>
          {/* Chỉ vẽ khi ĐÃ có email. `useAuth` hydrate bất đồng bộ sau khi
              server render, nên vẽ vô điều kiện sẽ chớp một nhịp "Đăng nhập
              với " rỗng đuôi. */}
          {user?.email ? (
            <Typography variant="caption" color="text.disabled">
              {t("shareLink.claim.signedInAs", { email: user.email })}
            </Typography>
          ) : null}
        </Stack>
        {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
        <Stack spacing={1.5} sx={{ alignItems: "center" }}>
          <ModernButton buttonVariant="primary" loading={busy} onClick={enroll} withArrow fullWidth>
            {t("shareLink.claim.enroll")}
          </ModernButton>
          {/* Đường thoát trỏ `/courses`, KHÔNG phải `/courses/<slug>`:
              `canViewOverview` (course-access.ts:46) trả false cho khoá PRIVATE
              với người chưa được mời và chưa ghi danh — tức đúng nhóm đang nhìn
              cổng này — nên trang giới thiệu sẽ 404 với họ. */}
          <MuiLink component={Link} href="/courses" underline="hover">
            {t("shareLink.backToCourses")}
          </MuiLink>
        </Stack>
      </Stack>
    </ShareEntryShell>
  );
}
