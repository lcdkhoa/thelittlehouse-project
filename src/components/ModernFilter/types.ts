import type { FilterValues } from "@/lib/filter-params";

export type { FilterValues };

export interface FilterOption {
  value: string;
  /** Nhãn ĐÃ dịch — caller tự gọi t() trước khi dựng config. */
  label: string;
  /**
   * Chuỗi phụ để ô tìm trong nhóm khớp thêm, khi nhãn không đủ để tìm ra mục.
   * Ví dụ nhóm "Chủ sở hữu": nhãn là tên hiển thị, nên một giáo viên đã có tên
   * sẽ KHÔNG tìm được bằng email nếu chỉ khớp nhãn. Không đặt ⇒ chỉ khớp nhãn.
   */
  searchText?: string;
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
      /**
       * `options` là enum đóng mà server cũng lọc theo đúng tập đó ⇒ `parseFilters`
       * bỏ giá trị URL lạ. Xem `FilterGroupShape.closedSet` để biết vì sao KHÔNG
       * bật cho nhóm id/facet.
       */
      closedSet?: boolean;
    }
  | {
      name: string;
      label: string;
      type: "single";
      options: FilterOption[];
      closedSet?: boolean;
    }
  | { name: string; label: string; type: "dateRange"; presets?: boolean };
