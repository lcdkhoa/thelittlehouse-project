"use client";

import { Box, Typography } from "@mui/material";
import { useId, useState } from "react";
import ModernChip from "@/components/ModernChip";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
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
  // Nhóm chip là một khối có nhãn: trình đọc màn hình phải đọc "Trạng thái,
  // nhóm" trước khi tới từng chip, nếu không người dùng nghe một dãy chip trôi
  // nổi không biết chúng thuộc bộ lọc nào.
  const labelId = useId();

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
    <Box sx={{ mb: 2.5 }} role="group" aria-labelledby={labelId}>
      <Typography
        id={labelId}
        variant="subtitle2"
        sx={{ fontWeight: 700, mb: 1, color: "text.primary" }}
      >
        {group.label}
      </Typography>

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
          <ModernChip
            key={option.value}
            label={option.label}
            selected={value.includes(option.value)}
            onClick={() => toggle(option.value)}
            size="small"
            sx={{ cursor: "pointer" }}
          />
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
