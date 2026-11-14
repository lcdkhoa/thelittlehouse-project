"use client";

import { Box, Typography } from "@mui/material";
import { useState } from "react";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { FilterChip } from "./parts";
import type { FilterGroup } from "./types";

/**
 * Một nhóm chip trong popup lọc.
 *
 * `multiselect` cộng dồn/bỏ từng giá trị; `single` thay thế giá trị cũ và bấm
 * lại thì tắt. Cả hai đều trả mảng — mảng rỗng nghĩa là "nhóm này không lọc",
 * và ModernFilter sẽ bỏ hẳn khoá khi ghép giá trị cuối cùng.
 *
 * Khi `searchable`, ô tìm chỉ lọc DANH SÁCH HIỂN THỊ. Chip đang được chọn luôn
 * hiện kể cả khi không khớp từ khoá — nếu ẩn đi thì người dùng gõ một từ khoá
 * rồi không còn cách nào bỏ chọn thứ đã chọn. Từ khoá khớp nhãn **và**
 * `option.searchText` nếu có (vd. email của chủ sở hữu, không nằm trong nhãn).
 */
export default function FilterChipGroup({
  group,
  value,
  onChange,
}: {
  group: Extract<FilterGroup, { type: "multiselect" | "single" }>;
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useTranslation();
  const [needle, setNeedle] = useState("");

  const searchable = group.type === "multiselect" && group.searchable === true;
  const trimmed = needle.trim().toLowerCase();

  const visible = !searchable
    ? group.options
    : group.options.filter(
        (o) =>
          value.includes(o.value) ||
          o.label.toLowerCase().includes(trimmed) ||
          (o.searchText?.toLowerCase().includes(trimmed) ?? false),
      );

  const toggle = (optionValue: string) => {
    const isOn = value.includes(optionValue);
    if (group.type === "single") {
      onChange(isOn ? [] : [optionValue]);
      return;
    }
    onChange(isOn ? value.filter((v) => v !== optionValue) : [...value, optionValue]);
  };

  return (
    <Box role="group" aria-label={group.label}>
      {searchable && (
        <ModernTextField
          kind="search"
          size="small"
          fullWidth
          aria-label={t("filter.searchInGroup")}
          placeholder={t("filter.searchInGroup")}
          value={needle}
          onChange={(e) => setNeedle(e.target.value)}
          onClear={() => setNeedle("")}
          sx={{ mb: 1 }}
        />
      )}

      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
        {visible.map((option) => (
          <FilterChip
            key={option.value}
            selected={value.includes(option.value)}
            onClick={() => toggle(option.value)}
          >
            {option.label}
          </FilterChip>
        ))}
        {visible.length === 0 && (
          <Typography variant="caption" color="text.secondary">
            {t("filter.noOption")}
          </Typography>
        )}
      </Box>
    </Box>
  );
}
