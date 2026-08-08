"use client";

import { Stack } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import ModernButton from "@/components/ModernButton";
import ModernHelpTooltip from "@/components/ModernHelpTooltip";
import ModernToggle from "@/components/ModernToggle";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSimulationSessionContext } from "@/contexts/SimulationSessionContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

/**
 * Công tắc "Mô phỏng học sinh" (D-349), nằm trong banner xem thử.
 *
 * **Mặc định TẮT.** Xem thử vẫn là góc nhìn soạn bài lỏng (D-227) cho tới khi
 * giáo viên chủ động xin các hạn chế của học sinh; bật sẵn thì ngay lần đầu bấm
 * "Xem thử" họ đã bị chính lịch phát hành / mật khẩu của mình chặn, rất dễ bị
 * hiểu nhầm là lỗi.
 *
 * "Bắt đầu lại" xoá tiến độ / lượt làm / lượt nghe của phiên. Nó CỐ Ý không xoá
 * cookie `lh-sim-unlock-*`: cookie đó chỉ ghi "module này tôi đã gõ mật khẩu
 * rồi", tự chết khi đóng trình duyệt, và bắt gõ lại sau mỗi lần bắt đầu lại chỉ
 * gây phiền chứ không an toàn thêm.
 */
export default function SimulationToggle({
  simulate,
  lessonId,
  courseSlug,
}: {
  simulate: boolean;
  lessonId: string | null;
  courseSlug: string;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const session = useSimulationSessionContext();

  const go = (next: boolean) => {
    // Tắt chế độ thì dọn luôn phiên: để lại dấu ✓ mô phỏng trên rail khi đã quay
    // về xem thử thường là nói dối về tiến độ thật.
    if (!next) session?.reset();
    const lesson = lessonId ? `?lesson=${lessonId}&` : "?";
    router.push(`/courses/${courseSlug}/learn${lesson}preview=1${next ? "&simulate=1" : ""}`);
  };

  return (
    <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, flexWrap: "wrap" }}>
      <ModernToggle
        size="small"
        label={
          <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
            {t("courses.player.simulate.label")}
            <ModernHelpTooltip
              title={t("courses.player.simulate.tooltip")}
              ariaLabel={t("courses.player.simulate.help")}
            />
          </Stack>
        }
        checked={simulate}
        onChange={(_, next) => go(next)}
      />
      {simulate ? (
        <ModernButton
          buttonVariant="ghost"
          size="small"
          onClick={() => {
            session?.reset();
            snackbar.success(t("courses.player.simulate.restarted"));
          }}
        >
          {t("courses.player.simulate.restart")}
        </ModernButton>
      ) : null}
    </Stack>
  );
}
