"use client";

import { Box, Stack } from "@mui/material";
import { useState } from "react";
import { CheckCircleIcon } from "@/components/icons";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import AttentionItemRow, { type AttentionRow } from "./AttentionItemRow";
import QueueItemRow, { type QueueRow } from "./QueueItemRow";

export type InboxFilter = "toGrade" | "returned" | "overdue" | "integrity";

export interface WorkInboxProps {
  toGrade: { rows: QueueRow[]; total: number };
  returned: { rows: QueueRow[]; total: number };
  attention: AttentionRow[];
}

/**
 * Số việc BẮT BUỘC = bài chờ chấm + cảnh báo liêm chính.
 *
 * Cố ý KHÔNG cộng "trả lại" (đang đợi học sinh nộp lại) và "quá hạn chưa nộp": mục
 * quá hạn không bao giờ tự biến mất (`Submission` không có "đã bỏ qua"), cộng vào thì
 * con số này không bao giờ về 0 và giáo viên thôi tin nó.
 */
export function requiredWorkCount(toGradeTotal: number, integrity: number): number {
  return toGradeTotal + integrity;
}

const sumCount = (items: AttentionRow[]) => items.reduce((s, i) => s + i.count, 0);

/** Thứ tự HIỂN THỊ chip. */
const CHIP_ORDER: InboxFilter[] = ["toGrade", "returned", "overdue", "integrity"];
/** Thứ tự chọn mặc định: gấp nhất trước. */
const DEFAULT_ORDER: InboxFilter[] = ["toGrade", "integrity", "returned", "overdue"];

const CHIP_LABEL_KEY: Record<InboxFilter, string> = {
  toGrade: "teach.hub.stats.toGrade",
  returned: "teach.hub.stats.returned",
  overdue: "teach.hub.stats.overdue",
  integrity: "teach.hub.stats.integrity",
};

/**
 * Hộp thư "Việc cần làm" của trang tổng: một danh sách duy nhất thay cho hai panel
 * "Cần chấm" + "Cần chú ý". Chip lọc theo loại việc; màu đỏ chỉ dành cho liêm chính.
 */
export default function WorkInbox({ toGrade, returned, attention }: WorkInboxProps) {
  const { t } = useTranslation();

  const integrityRows = attention.filter((a) => a.kind === "INTEGRITY");
  const overdueRows = attention.filter((a) => a.kind === "OVERDUE");
  const counts: Record<InboxFilter, number> = {
    toGrade: toGrade.total,
    returned: returned.total,
    overdue: sumCount(overdueRows),
    integrity: sumCount(integrityRows),
  };

  const [filter, setFilter] = useState<InboxFilter>(
    () => DEFAULT_ORDER.find((k) => counts[k] > 0) ?? "toGrade",
  );

  const required = requiredWorkCount(counts.toGrade, counts.integrity);
  const allEmpty = CHIP_ORDER.every((k) => counts[k] === 0);

  const queue = filter === "toGrade" ? toGrade : filter === "returned" ? returned : null;
  const rows =
    queue != null
      ? queue.rows.map((r) => <QueueItemRow key={r.submissionId} row={r} />)
      : (filter === "integrity" ? integrityRows : overdueRows).map((r) => (
          <AttentionItemRow key={`${r.kind}-${r.lessonId}`} row={r} />
        ));

  return (
    <ModernPanel
      title={t("teach.hub.inbox.title")}
      count={required || undefined}
      toolbar={
        <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap" }}>
          {CHIP_ORDER.map((k) => (
            <ModernChip
              key={k}
              size="small"
              // Đỏ CHỈ dành cho liêm chính, và chỉ khi thật sự có cảnh báo.
              tone={k === "integrity" && counts[k] > 0 ? "error" : "neutral"}
              selected={filter === k}
              label={t("teach.hub.inbox.chip", { label: t(CHIP_LABEL_KEY[k]), count: counts[k] })}
              onClick={() => setFilter(k)}
              sx={{ cursor: "pointer" }}
            />
          ))}
        </Stack>
      }
      action={
        filter === "overdue" ? (
          <ModernChip tone="neutral" size="small" label={t("teach.hub.attention.notRequired")} />
        ) : undefined
      }
      bodyPadding={allEmpty || rows.length === 0}
    >
      {allEmpty ? (
        <ModernEmptyState
          icon={<CheckCircleIcon size={32} />}
          description={t("teach.hub.inbox.empty")}
        />
      ) : rows.length === 0 ? (
        <ModernEmptyState
          icon={<CheckCircleIcon size={32} />}
          description={t("teach.hub.inbox.emptyFiltered")}
        />
      ) : (
        <>
          {rows}
          {queue && queue.total > queue.rows.length ? (
            <Box
              sx={{
                display: "flex",
                justifyContent: "flex-end",
                px: { xs: 2, sm: 2.5 },
                py: 1.25,
                borderTop: "1px solid",
                borderColor: "divider",
                fontSize: "0.8125rem",
                color: "text.secondary",
              }}
            >
              {t("teach.hub.queue.viewAll", { shown: queue.rows.length, count: queue.total })}
            </Box>
          ) : null}
        </>
      )}
    </ModernPanel>
  );
}
