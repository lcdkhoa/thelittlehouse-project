"use client";

import { CheckCircleIcon } from "@/components/icons";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import AttentionItemRow, { type AttentionRow } from "./AttentionItemRow";

export type { AttentionRow };

/**
 * Panel "Cần chú ý" — cố ý TÁCH khỏi hàng đợi chấm bài.
 *
 * Mục "quá hạn chưa nộp" không bao giờ tự biến mất (không có cơ chế "đã bỏ qua"
 * trong `Submission`): trộn nó vào hàng đợi thì con số kia không bao giờ về 0 và
 * giáo viên sẽ thôi tin vào nó.
 */
export default function AttentionPanel({ items }: { items: AttentionRow[] }) {
  const { t } = useTranslation();

  const total = items.reduce((s, i) => s + i.count, 0);

  return (
    <ModernPanel
      title={t("teach.hub.attention.title")}
      count={total || undefined}
      action={
        <ModernChip tone="neutral" size="small" label={t("teach.hub.attention.notRequired")} />
      }
      bodyPadding={items.length === 0}
    >
      {items.length === 0 ? (
        <ModernEmptyState
          icon={<CheckCircleIcon size={32} />}
          description={t("teach.hub.attention.empty")}
        />
      ) : (
        items.map((row) => <AttentionItemRow key={`${row.kind}-${row.lessonId}`} row={row} />)
      )}
    </ModernPanel>
  );
}
