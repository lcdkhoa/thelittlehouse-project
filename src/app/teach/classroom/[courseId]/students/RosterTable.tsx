"use client";

import { Avatar, Box, LinearProgress, Stack, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernPanel from "@/components/ModernPanel";
import ModernTable from "@/components/ModernTable";
import ModernTextField from "@/components/ModernTextField";
import type { ModernTableColumn } from "@/components/ModernTable/types";
import { useTranslation } from "@/contexts/LocaleContext";

export interface RosterRow {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  currentLesson: string | null;
  completed: number;
  total: number;
  percent: number;
  avgPercent: number | null;
  missing: number;
}

/**
 * Roster của MỘT lớp. Khác `/teach/students` cũ ở ba điểm: có cột điểm trung bình,
 * có cột chưa nộp, và bấm được vào từng em.
 *
 * Nút "Gỡ khỏi lớp" cố ý KHÔNG nằm ở đây mà ở trang chi tiết: huỷ ghi danh không
 * nên cách thao tác xem bài đúng một cú trượt chuột.
 */
export default function RosterTable({ courseId, rows }: { courseId: string; rows: RosterRow[] }) {
  const router = useRouter();
  const { t } = useTranslation();
  const [q, setQ] = useState("");

  const needle = q.trim().toLowerCase();
  const data = needle
    ? rows.filter(
        (r) => r.name.toLowerCase().includes(needle) || r.email.toLowerCase().includes(needle),
      )
    : rows;

  const columns: ModernTableColumn<RosterRow>[] = [
    {
      key: "student",
      title: t("teach.gradebook.student"),
      renderFn: (r) => (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1.25 }}>
          <Avatar src={r.image ?? undefined} sx={{ width: 30, height: 30, fontSize: 13 }}>
            {r.name[0]?.toUpperCase()}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
              {r.name}
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap>
              {r.email}
            </Typography>
          </Box>
        </Stack>
      ),
    },
    {
      key: "current",
      title: t("teach.hub.roster.colCurrent"),
      renderFn: (r) => (
        <Typography variant="body2" color={r.currentLesson ? "text.primary" : "text.secondary"}>
          {r.currentLesson ?? t("teach.students.notStarted")}
        </Typography>
      ),
    },
    {
      key: "progress",
      title: t("teach.hub.roster.colProgress"),
      width: "190px",
      renderFn: (r) => (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
          <LinearProgress
            variant="determinate"
            value={r.percent}
            color={r.percent < 40 ? "warning" : "success"}
            sx={{ flex: 1, height: 6, borderRadius: 3 }}
          />
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ minWidth: 52, fontVariantNumeric: "tabular-nums" }}
          >
            {r.completed}/{r.total}
          </Typography>
        </Stack>
      ),
    },
    {
      key: "avg",
      title: t("teach.hub.roster.colAvg"),
      align: "center",
      renderFn: (r) =>
        r.avgPercent == null ? (
          <Typography variant="body2" color="text.disabled">
            —
          </Typography>
        ) : (
          <Typography
            variant="body2"
            sx={{
              fontWeight: 700,
              fontVariantNumeric: "tabular-nums",
              color:
                r.avgPercent >= 70
                  ? "success.main"
                  : r.avgPercent >= 50
                    ? "warning.main"
                    : "error.main",
            }}
          >
            {r.avgPercent}%
          </Typography>
        ),
    },
    {
      key: "missing",
      title: t("teach.hub.roster.colMissing"),
      align: "center",
      renderFn: (r) =>
        r.missing > 0 ? (
          <ModernChip size="small" tone="warning" label={String(r.missing)} />
        ) : (
          <Typography variant="body2" color="text.disabled">
            0
          </Typography>
        ),
    },
    {
      key: "action",
      title: "",
      align: "right",
      // Cả dòng bấm được là tiện ích cho chuột; nút này mới là control thật để
      // người dùng bàn phím và trình đọc màn hình đi vào được trang của em đó.
      renderFn: (r) => (
        <ModernButton
          size="small"
          buttonVariant="ghost"
          onClick={(e) => {
            e.stopPropagation();
            router.push(`/teach/classroom/${courseId}/students/${r.userId}`);
          }}
        >
          {t("teach.hub.roster.view")}
        </ModernButton>
      ),
    },
  ];

  return (
    <ModernPanel
      title={t("teach.hub.roster.title")}
      count={rows.length || undefined}
      action={
        // Chỉ nói rõ bảng đang xếp theo thứ tự nào — không phải nút đổi thứ tự.
        <ModernChip size="small" tone="neutral" label={t("teach.hub.roster.sortLowest")} />
      }
      toolbar={
        <ModernTextField
          kind="search"
          placeholder={t("teach.hub.roster.search")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onClear={() => setQ("")}
          size="small"
          sx={{ maxWidth: 360 }}
        />
      }
      bodyPadding={false}
    >
      <ModernTable
        columns={columns}
        data={data}
        rowKey="userId"
        paginated={false}
        emptyMessage={t("teach.hub.roster.empty")}
        onRowClick={(r) => router.push(`/teach/classroom/${courseId}/students/${r.userId}`)}
        flush
      />
    </ModernPanel>
  );
}
