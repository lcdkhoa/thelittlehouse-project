/**
 * Số học thuần của trần ghế (spec §13.5). KHÔNG import prisma, KHÔNG "server-only"
 * — mọi phép tính ở đây phải test được bằng bảng, không cần mock.
 *
 * Ghế = số học viên trong các lớp MANAGED đang mở. **Không có tham số thời gian
 * nào trong công thức**: thứ quyết định "em này còn là học sinh của tôi không" là
 * giáo viên, không phải đồng hồ (Đ4 — đảo trục cửa sổ 30 ngày của D-272, vì không
 * con số nào (30/45/60) đúng cho cả khóa cấp tốc 1 tuần và khóa APTIS 4 tháng).
 */

const DAY_MS = 86_400_000;

/**
 * Độ dài kỳ thanh toán theo ngày. Khớp `Order.interval` / `PlanPrice.interval`
 * (`BILLING_INTERVALS` trong validation.ts) và khớp quy ước 30 ngày/tháng mà
 * `grantTierByAdmin` đang dùng (`months * 30`).
 */
const TERM_DAYS: Record<string, number> = {
  MONTH: 30,
  QUARTER: 90,
  YEAR: 365,
};

/**
 * Trần hiệu dụng = trần của gói + ngoại lệ admin CÒN HIỆU LỰC (§3.6).
 *
 * Mốc hết hạn so bằng `>` — đúng mốc là đã hết. Hết hạn **không đuổi ai**: trần
 * chỉ được kiểm lúc nhận thêm người, nên một tài khoản đang vượt trần vẫn giữ
 * nguyên học viên, chỉ là không thêm được nữa.
 *
 * `bonusSeats` âm (dữ liệu bẩn) bị bỏ qua thay vì trừ đi — một cột `Int` không có
 * `CHECK` nên phòng xa; và một ngoại lệ không bao giờ được làm trần NHỎ hơn gói.
 */
export function effectiveSeatLimit(
  planLimit: number,
  bonusSeats: number,
  bonusExpiresAt: Date | null | undefined,
  now: Date,
): number {
  const base = Math.max(0, planLimit);
  const alive = bonusSeats > 0 && !!bonusExpiresAt && bonusExpiresAt.getTime() > now.getTime();
  return base + (alive ? bonusSeats : 0);
}

/** Còn nhận thêm được bao nhiêu người. Không bao giờ âm (có thể đang vượt trần). */
export function seatsRemaining(limit: number, current: number): number {
  return Math.max(0, limit - current);
}

/**
 * Admin "đang vượt trần" filter (§13.8 luật 5): so sánh used với trần hiệu dụng.
 * Hết hạn bonus ⇒ không cộng; đang vượt vẫn true (không đuổi — chỉ chặn nhận thêm).
 */
export function isOverSeatCap(
  used: number,
  planLimit: number,
  bonusSeats: number,
  bonusExpiresAt: Date | null | undefined,
  now: Date,
): boolean {
  return used > effectiveSeatLimit(planLimit, bonusSeats, bonusExpiresAt, now);
}

/**
 * Cả lô có vừa không — **cả lô ăn hoặc cả lô bỏ**, nhận nửa lô rồi báo lỗi là
 * trạng thái không ai giải thích được cho giáo viên.
 *
 * `adding <= 0` luôn vừa: một tài khoản đang vượt trần vẫn phải làm được những
 * việc không nhận thêm người (sửa tên lớp, gỡ học viên, kết thúc lớp).
 */
export function fitsSeats(limit: number, current: number, adding: number): boolean {
  if (adding <= 0) return true;
  return current + adding <= limit;
}

export type BillingInterval = "MONTH" | "QUARTER" | "YEAR";

/**
 * Kỳ thanh toán hiện tại của một chủ khóa, dùng cho **chỉ số lượt cộng dồn chỉ để
 * HIỂN THỊ**, không chặn (Đ5/Đ12: kỳ của GÓI, không dùng lại `periodKey` theo
 * tháng của băng thông).
 *
 * Cửa sổ = `[paidAt, paidAt + độ dài kỳ)` — biên trái đóng, biên phải mở. Rơi vào
 * **fallback năm dương lịch** khi: chưa có đơn PAID nào; `interval` không nhận ra;
 * hoặc `now` nằm ngoài cửa sổ (đã hết hạn không gia hạn, hoặc `paidAt` ở tương lai
 * do lệch giờ). Nói "kỳ thanh toán" cho một tài khoản đã rơi về free là vô nghĩa,
 * còn năm dương lịch là mốc người dùng tự hiểu được.
 *
 * **NỢ CÓ Ý THỨC:** nhánh fallback dùng năm **UTC**, nên trong khoảng 00:00–07:00
 * giờ VN ngày 1/1 nó vẫn trả kỳ của năm trước (lệch 7 giờ ở đúng một biên). Chấp
 * nhận vì đây là con số **chỉ hiển thị**, không chặn ai; và thêm hằng `+07:00` ở
 * đây sẽ trùng lặp với engine múi giờ mà pha 3 (§4.2) phải xây — khi có helper đó
 * thì đổi nhánh này sang dùng nó.
 */
export function billingPeriodRange(
  paidAt: Date | null | undefined,
  interval: string | null | undefined,
  now: Date,
): { from: Date; to: Date } {
  const days = interval ? TERM_DAYS[interval] : undefined;
  if (paidAt && days) {
    const from = paidAt;
    const to = new Date(paidAt.getTime() + days * DAY_MS);
    if (now.getTime() >= from.getTime() && now.getTime() < to.getTime()) return { from, to };
  }
  const year = now.getUTCFullYear();
  return {
    from: new Date(Date.UTC(year, 0, 1)),
    to: new Date(Date.UTC(year + 1, 0, 1)),
  };
}
