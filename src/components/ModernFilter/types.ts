import type { FilterValues } from "@/lib/filter-params";

export type { FilterValues };

export interface FilterOption {
  value: string;
  /** Nhãn ĐÃ dịch — caller tự gọi t() trước khi dựng config. */
  label: string;
}

export type FilterGroup =
  | {
      name: string;
      /** Nhãn ĐÃ dịch. */
      label: string;
      type: "multiselect";
      options: FilterOption[];
      /** Bật ô tìm trong nhóm khi danh sách dài (chủ đề, chủ sở hữu, thẻ). */
      searchable?: boolean;
    }
  | { name: string; label: string; type: "single"; options: FilterOption[] }
  | { name: string; label: string; type: "dateRange"; presets?: boolean };
