/**
 * Dịch một preset ngày (+ khoảng tuỳ chỉnh) thành cặp mốc ISO.
 *
 * Mốc tính theo **ngày địa phương** của trình duyệt, không phải UTC — giữ đúng
 * hành vi của hai bản copy cũ trong /admin/orders và /admin/audits mà hàm này
 * thay thế. Đổi sang UTC sẽ làm lệch kết quả của người dùng ở múi giờ khác.
 *
 * Chỉ trả về khoá thực sự có mốc: "7days" cố ý KHÔNG có `to` (nghĩa là "từ 7
 * ngày trước tới bây giờ"), và "custom" thiếu một đầu thì đầu đó vắng mặt.
 */
export const DATE_PRESETS = ["all", "today", "yesterday", "7days", "30days", "custom"] as const;

export type DatePreset = (typeof DATE_PRESETS)[number];

const startOfDay = (d: Date) => {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  return r;
};

const endOfDay = (d: Date) => {
  const r = new Date(d);
  r.setHours(23, 59, 59, 999);
  return r;
};

export function computeDateRange(
  preset: string,
  startDate: string,
  endDate: string,
): { from?: string; to?: string } {
  const now = new Date();
  switch (preset) {
    case "today":
      return { from: startOfDay(now).toISOString(), to: endOfDay(now).toISOString() };
    case "yesterday": {
      const y = new Date(now);
      y.setDate(now.getDate() - 1);
      return { from: startOfDay(y).toISOString(), to: endOfDay(y).toISOString() };
    }
    case "7days": {
      const b = new Date(now);
      b.setDate(now.getDate() - 7);
      return { from: startOfDay(b).toISOString() };
    }
    case "30days": {
      const b = new Date(now);
      b.setDate(now.getDate() - 30);
      return { from: startOfDay(b).toISOString() };
    }
    case "custom":
      return {
        from: startDate ? startOfDay(new Date(startDate)).toISOString() : undefined,
        to: endDate ? endOfDay(new Date(endDate)).toISOString() : undefined,
      };
    default:
      return {};
  }
}

/**
 * Dạng lưu trong FilterValues cho nhóm dateRange:
 *   ["7days"]  hoặc  ["custom", "2026-07-01", "2026-07-31"]
 * Trả về cặp mốc ISO tương ứng. Mảng rỗng/undefined ⇒ không lọc.
 */
export function dateRangeFromValue(value: string[] | undefined): { from?: string; to?: string } {
  if (!value || value.length === 0) return {};
  const [preset, start = "", end = ""] = value;
  return computeDateRange(preset, start, end);
}
