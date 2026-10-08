"use client";

import { Box, Stack } from "@mui/material";
import type { ReactNode } from "react";
import { ClipboardCheckIcon } from "@/components/icons";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import QueueItemRow, { type QueueRow } from "./QueueItemRow";

export type { QueueRow };

/**
 * Panel "Cần chấm" — việc BẮT BUỘC phải làm, tách khỏi "Cần chú ý".
 * Cũ nhất trước: bài chờ lâu nhất là bài đang chặn một học sinh lâu nhất.
 */
export default function GradingQueue({
  items,
  total,
  title,
  footer,
}: {
  items: QueueRow[];
  /** Tổng số việc tồn đọng, có thể lớn hơn số dòng đang hiện. */
  total: number;
  /** Đổi tiêu đề khi panel này nhúng trong tab Tổng quan của một lớp. */
  title?: string;
  /** Thay dòng "đang hiện X trên Y" bằng một chân panel riêng (vd. link sang tab). */
  footer?: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <ModernPanel
      title={title ?? t("teach.hub.queue.title")}
      count={total || undefined}
      action={<ModernChip tone="neutral" size="small" label={t("teach.hub.queue.oldestFirst")} />}
      bodyPadding={items.length === 0}
    >
      {items.length === 0 ? (
        <ModernEmptyState
          icon={<ClipboardCheckIcon size={32} />}
          description={t("teach.hub.queue.empty")}
        />
      ) : (
        <>
          {items.map((row) => (
            <QueueItemRow key={row.submissionId} row={row} />
          ))}
          {footer ??
            (total > items.length ? (
              <Stack
                direction="row"
                sx={{
                  justifyContent: "flex-end",
                  px: { xs: 2, sm: 2.5 },
                  py: 1.25,
                  borderTop: "1px solid",
                  borderColor: "divider",
                }}
              >
                {/* Đợt 1 chưa có trang danh sách đầy đủ. Nói thẳng đang hiện bao
                  nhiêu trên tổng bao nhiêu, thay vì một nút dẫn tới chỗ chưa có. */}
                <Box component="span" sx={{ fontSize: "0.8125rem", color: "text.secondary" }}>
                  {t("teach.hub.queue.viewAll", { shown: items.length, count: total })}
                </Box>
              </Stack>
            ) : null)}
        </>
      )}
    </ModernPanel>
  );
}
