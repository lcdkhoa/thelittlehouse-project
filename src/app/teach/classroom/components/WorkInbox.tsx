"use client";

import { Box, Stack } from "@mui/material";
import Link from "next/link";
import { CheckCircleIcon } from "@/components/icons";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPagination from "@/components/ModernPagination";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import type { InboxFilter } from "@/lib/classroom-pagination";
import AttentionItemRow, { type AttentionRow } from "./AttentionItemRow";
import QueueItemRow, { type QueueRow } from "./QueueItemRow";

export type { InboxFilter };

export interface WorkInboxProps {
  /** Loại việc đang xem — đến từ `?inbox=` (đã được server ép về miền hợp lệ). */
  filter: InboxFilter;
  /** Tổng mỗi loại, để chip luôn hiện đủ cả bốn con số. */
  counts: Record<InboxFilter, number>;
  /**
   * Tổng số DÒNG của loại đang xem (để chia trang). Khác `counts[filter]` với quá hạn /
   * liêm chính: chip đếm học sinh hoặc lượt thi, còn mỗi dòng là một bài học.
   */
  rowTotal: number;
  /** Dòng của TRANG hiện tại. Chỉ một trong hai có dữ liệu, tuỳ `filter`. */
  queueRows: QueueRow[];
  attentionRows: AttentionRow[];
  page: number;
  pageSize: number;
  basePath: string;
  /** Mọi tham số URL hiện có, TRỪ `inbox` và `inboxPage` — chip/pager tự thêm hai tham số đó. */
  baseParams: Record<string, string>;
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

/** Thứ tự HIỂN THỊ chip. */
const CHIP_ORDER: InboxFilter[] = ["toGrade", "returned", "overdue", "integrity"];

const CHIP_LABEL_KEY: Record<InboxFilter, string> = {
  toGrade: "teach.hub.stats.toGrade",
  returned: "teach.hub.stats.returned",
  overdue: "teach.hub.stats.overdue",
  integrity: "teach.hub.stats.integrity",
};

/**
 * Hộp thư "Việc cần làm" của trang tổng: một danh sách duy nhất, phân trang theo URL.
 * Chip là link thật (`?inbox=`) nên tải lại / chia sẻ link giữ nguyên chỗ đang xem;
 * màu đỏ chỉ dành cho liêm chính.
 */
export default function WorkInbox({
  filter,
  counts,
  rowTotal,
  queueRows,
  attentionRows,
  page,
  pageSize,
  basePath,
  baseParams,
}: WorkInboxProps) {
  const { t } = useTranslation();

  const required = requiredWorkCount(counts.toGrade, counts.integrity);
  const allEmpty = CHIP_ORDER.every((k) => counts[k] === 0);
  const isQueue = filter === "toGrade" || filter === "returned";
  const hasRows = isQueue ? queueRows.length > 0 : attentionRows.length > 0;

  const chipHref = (k: InboxFilter) => {
    const sp = new URLSearchParams(baseParams);
    sp.set("inbox", k);
    return `${basePath}?${sp.toString()}`;
  };

  return (
    <ModernPanel
      title={t("teach.hub.inbox.title")}
      count={required || undefined}
      toolbar={
        <Stack
          direction="row"
          component="nav"
          aria-label={t("teach.hub.inbox.title")}
          sx={{ gap: 0.75, flexWrap: "wrap" }}
        >
          {CHIP_ORDER.map((k) => {
            const selected = filter === k;
            return (
              <Box
                key={k}
                component={Link}
                href={chipHref(k)}
                aria-current={selected ? "true" : undefined}
                sx={{ textDecoration: "none", borderRadius: 2 }}
              >
                <ModernChip
                  size="small"
                  // Đỏ CHỈ dành cho liêm chính, và chỉ khi thật sự có cảnh báo.
                  tone={
                    selected ? "brand" : k === "integrity" && counts[k] > 0 ? "error" : "neutral"
                  }
                  label={t("teach.hub.inbox.chip", {
                    label: t(CHIP_LABEL_KEY[k]),
                    count: counts[k],
                  })}
                  sx={{ cursor: "pointer" }}
                />
              </Box>
            );
          })}
        </Stack>
      }
      action={
        filter === "overdue" && !allEmpty ? (
          <ModernChip tone="neutral" size="small" label={t("teach.hub.attention.notRequired")} />
        ) : undefined
      }
      bodyPadding={allEmpty || !hasRows}
    >
      {allEmpty ? (
        <ModernEmptyState
          icon={<CheckCircleIcon size={32} />}
          description={t("teach.hub.inbox.empty")}
        />
      ) : !hasRows ? (
        <ModernEmptyState
          icon={<CheckCircleIcon size={32} />}
          description={t("teach.hub.inbox.emptyFiltered")}
        />
      ) : (
        <>
          {isQueue
            ? queueRows.map((r) => <QueueItemRow key={r.submissionId} row={r} />)
            : attentionRows.map((r) => (
                <AttentionItemRow key={`${r.kind}-${r.lessonId}`} row={r} />
              ))}
          <Box
            sx={{
              px: { xs: 2, sm: 2.5 },
              py: 1.25,
              borderTop: "1px solid",
              borderColor: "divider",
            }}
          >
            <ModernPagination
              page={page}
              pageSize={pageSize}
              total={rowTotal}
              basePath={basePath}
              params={{ ...baseParams, inbox: filter }}
              pageParam="inboxPage"
              // Hai bảng phân trang trên một trang: đừng để Next kéo trang lên, mất chỗ đang đọc.
              scroll={false}
            />
          </Box>
        </>
      )}
    </ModernPanel>
  );
}
