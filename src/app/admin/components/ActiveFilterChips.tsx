"use client";

import { Box, Chip } from "@mui/material";
import type { FilterGroup, FilterValues } from "@/components/ModernFilter";
import { readDateGroup } from "@/components/ModernFilter/date-group-value";
import { XIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

export interface ActiveFilterChipsProps {
  config: FilterGroup[];
  value: FilterValues;
  onApply: (value: FilterValues) => void;
}

const pad2 = (value: number) => String(value).padStart(2, "0");

const formatDay = (date: Date | null) =>
  date ? `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}` : "…";

export default function ActiveFilterChips({ config, value, onApply }: ActiveFilterChipsProps) {
  const { t } = useTranslation();
  const now = new Date();

  const describe = (group: FilterGroup, raw: string[]): string => {
    if (group.type === "dateRange") {
      const display = readDateGroup(raw, now);
      if (display.preset) return t(`filter.datePresets.${display.preset}`);
      if (display.from || display.to) return `${formatDay(display.from)}–${formatDay(display.to)}`;
      return raw.join(", ");
    }
    return raw
      .map((item) => group.options.find((option) => option.value === item)?.label ?? item)
      .join(", ");
  };

  const removeGroup = (name: string) => {
    const next: FilterValues = { ...value };
    delete next[name];
    onApply(next);
  };

  const active = config.flatMap((group) => {
    const raw = value[group.name];
    if (!Array.isArray(raw) || raw.length === 0) return [];
    return [{ group, label: describe(group, raw) }];
  });

  if (active.length === 0) return null;

  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
      {active.map(({ group, label }) => (
        <Chip
          key={group.name}
          size="small"
          color="primary"
          variant="outlined"
          label={`${group.label}: ${label}`}
          onDelete={() => removeGroup(group.name)}
          deleteIcon={
            <Box
              component="span"
              role="button"
              aria-label={`${t("admin.filterChips.remove")} ${group.label}`}
              sx={{ display: "inline-flex" }}
            >
              <XIcon size={12} />
            </Box>
          }
          sx={{ borderRadius: "var(--lh-radius-pill)" }}
        />
      ))}
    </Box>
  );
}
