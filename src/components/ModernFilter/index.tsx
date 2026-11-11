"use client";

import { Divider, Popover } from "@mui/material";
import { Fragment, useEffect, useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import { countActiveFilters, pruneInactiveFilters, type FilterValues } from "@/lib/filter-params";
import FilterChipGroup from "./FilterChipGroup";
import FilterDateGroup from "./FilterDateGroup";
import { FilterActions, FilterSection, FilterTrigger } from "./parts";
import type { FilterGroup } from "./types";

export type { FilterGroup, FilterOption, FilterValues } from "./types";

/**
 * Bộ lọc dùng chung dạng popup. CONTROLLED HOÀN TOÀN — nó không fetch, không
 * đụng URL, không biết Prisma. Nơi gọi tự dịch `FilterValues` thành query param
 * (trang admin/teach) hoặc thành predicate lọc trên client (bảng roster).
 *
 * Vì sao controlled: ba nhóm bề mặt dùng ba cơ chế lưu trạng thái khác nhau
 * (URL param + server render / client state + fetch / mảng đã tải sẵn). Một
 * component tự ôm persistence sẽ vỡ ít nhất hai trong ba.
 *
 * Trạng thái trong popup là `draft`; chỉ Apply mới đẩy ra ngoài. Badge đếm theo
 * `value` (đã áp dụng) chứ KHÔNG theo `draft` — nếu đếm draft thì người dùng
 * chọn vài chip rồi đóng popup sẽ thấy badge nói dối.
 */
export default function ModernFilter({
  config,
  value,
  onApply,
  label,
}: {
  config: FilterGroup[];
  value: FilterValues;
  onApply: (next: FilterValues) => void;
  label?: string;
}) {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLButtonElement | null>(null);
  const [draft, setDraft] = useState<FilterValues>(value);

  // Popup đóng ⇒ vứt draft, lấy lại giá trị đang áp dụng. Nếu không, lần mở sau
  // sẽ hiện lại những lựa chọn mà người dùng đã cố ý bỏ dở.
  useEffect(() => {
    if (!anchorEl) setDraft(value);
  }, [anchorEl, value]);

  // Đếm theo config để biết nhóm nào là dateRange: một nhóm ngày "Tuỳ chỉnh"
  // chưa chọn mốc nào KHÔNG lọc gì, nên không được lên badge.
  const activeCount = countActiveFilters(value, config);

  const setGroup = (name: string, next: string[]) => {
    setDraft((prev) => {
      const copy = { ...prev };
      // Mảng rỗng ⇒ XOÁ khoá. Không bao giờ để lọt `[]` xuống tầng dưới:
      // Prisma dịch `{ in: [] }` thành khớp 0 dòng, tức bảng trắng trơn.
      if (next.length === 0) delete copy[name];
      else copy[name] = next;
      return copy;
    });
  };

  const close = () => setAnchorEl(null);

  const apply = () => {
    // Lọc bỏ nhóm không thực sự lọc trước khi đẩy ra ngoài — nếu không, một
    // khoảng ngày "Tuỳ chỉnh" chưa chọn mốc sẽ làm caller đổi state, nhảy về
    // trang 1 và refetch mà kết quả không đổi.
    onApply(pruneInactiveFilters(draft, config));
    close();
  };

  const reset = () => {
    // Reset áp dụng LUÔN. Nếu chỉ xoá draft, người dùng bấm Xoá rồi đóng popup
    // sẽ tưởng đã xoá filter trong khi danh sách không đổi.
    onApply({});
    close();
  };

  const triggerLabel = label ?? t("filter.button");

  return (
    <>
      <FilterTrigger
        count={activeCount}
        open={Boolean(anchorEl)}
        label={triggerLabel}
        onClick={(e) => setAnchorEl(e.currentTarget)}
      />

      <Popover
        open={Boolean(anchorEl)}
        anchorEl={anchorEl}
        onClose={close}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          paper: {
            sx: {
              mt: 1,
              p: 2.5,
              // KHÔNG set `borderRadius` ở đây: `sx.borderRadius` là HỆ SỐ NHÂN
              // của `theme.shape.borderRadius` (= radius.md, 18px), nên giá trị 1
              // trùng khít với `MuiPaper.styleOverrides.rounded` mà theme đã áp —
              // một override không làm gì. (Giá trị 3 trước đây = 54px, méo như
              // viên thuốc; đó là lý do dòng này từng tồn tại.)
              // KHÔNG dùng 100vw: Popover kẹp vị trí theo `marginThreshold` (16px)
              // bằng một chuỗi if/else-if, nên khi paper rộng đúng bằng viewport
              // nó bị đẩy sang `left: -16px` rồi không kẹp lại — mất 16px bên
              // trái (gần hết padding). Trừ sẵn 2×16px để luôn nằm trong màn.
              width: { xs: "calc(100vw - 32px)", sm: 400 },
              maxWidth: "calc(100vw - 32px)",
            },
          },
        }}
      >
        {config.map((group, index) => (
          <Fragment key={group.name}>
            {group.type === "dateRange" && index > 0 && <Divider sx={{ my: 2 }} />}
            {group.type === "dateRange" ? (
              <FilterDateGroup
                group={group}
                value={draft[group.name] ?? []}
                onChange={(next) => setGroup(group.name, next)}
              />
            ) : (
              <FilterSection title={group.label}>
                <FilterChipGroup
                  group={group}
                  value={draft[group.name] ?? []}
                  onChange={(next) => setGroup(group.name, next)}
                />
              </FilterSection>
            )}
          </Fragment>
        ))}

        <FilterActions onReset={reset} onApply={apply} resetDisabled={activeCount === 0} />
      </Popover>
    </>
  );
}
