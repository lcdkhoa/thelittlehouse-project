"use client";

import { Box, Typography } from "@mui/material";
import ModernDateTimePicker from "@/components/ModernDateTimePicker";
import { useTranslation } from "@/contexts/LocaleContext";
import {
  DATE_GROUP_RANGE_PRESETS,
  customValue,
  presetValue,
  readDateGroup,
  type DateGroupPresetToken,
} from "./date-group-value";
import { FilterSection } from "./parts";
import type { FilterGroup } from "./types";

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
  const display = readDateGroup(value, new Date());
  const rangePresets = DATE_GROUP_RANGE_PRESETS.map((p) => ({
    labelKey: p.labelKey,
    getRange: p.getRange,
  }));

  const tokenForLabelKey = (labelKey: string): DateGroupPresetToken | undefined =>
    DATE_GROUP_RANGE_PRESETS.find((p) => p.labelKey === labelKey)?.token;

  const handleRangePreset = (labelKey: string) => {
    const token = tokenForLabelKey(labelKey);
    if (token) onChange(presetValue(token));
  };

  return (
    <FilterSection title={group.label}>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)",
          gap: 1.5,
        }}
      >
        <ModernDateTimePicker
          mode="date"
          size="small"
          labelPlacement="above"
          fullWidth
          label={t("filter.dateFrom")}
          placeholder={t("filter.datePlaceholder")}
          id={`${group.name}-from`}
          value={display.from}
          rangePresets={rangePresets}
          onRangePreset={(_, preset) => handleRangePreset(preset.labelKey)}
          onChange={(d) => onChange(customValue(d as Date | null, display.to))}
          maxDateTime={display.to ?? undefined}
        />
        <ModernDateTimePicker
          mode="date"
          size="small"
          labelPlacement="above"
          fullWidth
          label={t("filter.dateTo")}
          placeholder={t("filter.datePlaceholder")}
          id={`${group.name}-to`}
          value={display.to}
          rangePresets={rangePresets}
          onRangePreset={(_, preset) => handleRangePreset(preset.labelKey)}
          onChange={(d) => onChange(customValue(display.from, d as Date | null))}
          minDateTime={display.from ?? undefined}
        />
      </Box>
      {display.preset && (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
          {t(`filter.datePresets.${display.preset}`)}
        </Typography>
      )}
    </FilterSection>
  );
}
