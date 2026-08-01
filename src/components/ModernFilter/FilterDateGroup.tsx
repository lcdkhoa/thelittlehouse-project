"use client";

import { Box, Typography } from "@mui/material";
import { useId } from "react";
import ModernChip from "@/components/ModernChip";
import ModernDateTimePicker, { type DateRange } from "@/components/ModernDateTimePicker";
import { useTranslation } from "@/contexts/LocaleContext";
import type { FilterGroup } from "./types";

/** Preset hiển thị; "all" cố ý KHÔNG lưu vào giá trị — nó nghĩa là "bỏ lọc". */
const PRESETS = ["all", "today", "yesterday", "7days", "30days", "custom"] as const;

const ymd = (d: Date | null) =>
  d
    ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate(),
      ).padStart(2, "0")}`
    : "";

/**
 * Nhóm lọc theo thời gian: một hàng chip preset, và khi chọn "Tuỳ chỉnh" thì
 * hiện thêm ô chọn khoảng ngày.
 *
 * Giá trị lưu dạng `["7days"]` hoặc `["custom", "2026-07-01", "2026-07-31"]`.
 * Chọn "Tất cả" (hoặc bấm lại preset đang bật) trả về `[]` — tức bỏ khoá này
 * hẳn, chứ không lưu chuỗi "all", để `countActiveFilters` không đếm nhầm là
 * đang lọc.
 */
export default function FilterDateGroup({
  group,
  value,
  onChange,
}: {
  group: Extract<FilterGroup, { type: "dateRange" }>;
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useTranslation();
  const [preset = "", start = "", end = ""] = value;
  const labelId = useId();

  const pick = (next: string) => {
    if (next === "all" || next === preset) {
      onChange([]);
      return;
    }
    onChange(next === "custom" ? ["custom", start, end] : [next]);
  };

  return (
    <Box sx={{ mb: 2.5 }} role="group" aria-labelledby={labelId}>
      <Typography id={labelId} variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
        {group.label}
      </Typography>

      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
        {PRESETS.map((p) => (
          <ModernChip
            key={p}
            label={t(`filter.datePresets.${p}`)}
            selected={p === "all" ? preset === "" : preset === p}
            onClick={() => pick(p)}
            size="small"
            sx={{ cursor: "pointer" }}
          />
        ))}
      </Box>

      {preset === "custom" && (
        <Box sx={{ mt: 1.5, maxWidth: 360 }} data-testid="filter-date-range">
          <ModernDateTimePicker
            mode="range"
            size="small"
            fullWidth
            value={[
              start ? new Date(`${start}T00:00:00`) : null,
              end ? new Date(`${end}T00:00:00`) : null,
            ]}
            onChange={(v) => {
              const [s, e] = v as DateRange;
              onChange(["custom", ymd(s), ymd(e)]);
            }}
          />
        </Box>
      )}
    </Box>
  );
}
