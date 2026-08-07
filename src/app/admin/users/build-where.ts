import type { Prisma } from "@prisma/client";
import { csvEnum } from "@/lib/validation";

const csv = (v: string) =>
  v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Ba nhóm này là **enum đóng**, và `UsersToolbar` khai chúng `closedSet` nên
 * popup đã bỏ giá trị URL lạ. Server phải đọc CÙNG một tập (§6.2): nếu server
 * vẫn lọc theo `?role=batky` thì badge hiện 0 mà bảng trắng trơn — lời nói dối
 * ngược, còn khó hiểu hơn lỗi badge đếm sai.
 */
const roleParam = csvEnum(["admin", "teacher", "student"] as const);
const statusParam = csvEnum(["active", "banned"] as const);
const tierParam = csvEnum(["free", "premium", "ultra"] as const);

/**
 * Dựng `where` cho danh sách người dùng từ các tham số URL.
 *
 * Điều kiện `q` và điều kiện trạng thái ĐỀU sinh ra khoá `OR`. Nếu đặt cả hai
 * trực tiếp trong một object literal thì cái sau đè mất cái trước — một người
 * dùng vừa tìm kiếm vừa lọc "đang hoạt động" sẽ mất một trong hai điều kiện.
 * Vì vậy chúng được gộp qua `AND`.
 *
 * `overSeatIds` là tập tính sẵn (không phải cột), truyền từ ngoài vào.
 * `null` = không bật lọc ghế; `[]` = bật lọc mà không ai vượt ghế (khớp 0 dòng).
 */
export function buildUsersWhere({
  q,
  role,
  status,
  tier,
  overSeatIds,
  demoOnly,
}: {
  q: string;
  role: string;
  status: string;
  tier: string;
  overSeatIds: string[] | null;
  demoOnly: boolean;
}): Prisma.UserWhereInput {
  const roles = roleParam.parse(role);
  const tiers = tierParam.parse(tier);
  const statuses = statusParam.parse(status);

  const conditions: Prisma.UserWhereInput[] = [];
  if (q) {
    conditions.push({
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
      ],
    });
  }
  // Chọn CẢ "active" lẫn "banned" = không lọc theo trạng thái (hai giá trị phủ
  // hết tập), nên chỉ xử lý khi đúng một giá trị được chọn.
  if (statuses?.length === 1 && statuses[0] === "active") {
    conditions.push({ OR: [{ banned: false }, { banned: null }] });
  }
  if (statuses?.length === 1 && statuses[0] === "banned") {
    conditions.push({ banned: true });
  }
  // `User.tier` là `String?` và bảng render `u.tier ?? "free"` (page.tsx), nên một
  // dòng tier NULL hiển thị là "Miễn phí". Lọc "Miễn phí" mà chỉ `{ in: ["free"] }`
  // thì `WHERE tier IN ('free')` bỏ qua NULL ⇒ dòng đó hiện là Miễn phí trong bảng
  // nhưng biến mất khi lọc Miễn phí. Cùng ca với `banned` ở trên. Đi qua
  // `conditions` vì nó sinh khoá `OR`, đặt thẳng vào object literal sẽ đè mất `OR`
  // của ô tìm kiếm.
  if (tiers?.length) {
    conditions.push(
      tiers.includes("free")
        ? { OR: [{ tier: { in: tiers } }, { tier: null }] }
        : { tier: { in: tiers } },
    );
  }

  return {
    // Tài khoản demo/marketing ẩn khỏi danh sách chính theo mặc định (D-343) —
    // KHÁC các lọc khác ở trên: đây là loại trừ mặc định, không phải "bỏ lọc =
    // không ràng buộc gì". Luôn set, không điều kiện.
    isDemo: demoOnly,
    ...(overSeatIds ? { id: { in: overSeatIds } } : {}),
    // `.length &&` bắt buộc — `{ in: [] }` khớp 0 dòng chứ không phải "bỏ lọc".
    ...(roles?.length ? { role: { in: roles } } : {}),
    ...(conditions.length ? { AND: conditions } : {}),
  };
}

/**
 * `?filter=` (bộ lọc ghế) là nhóm **single** + **`closedSet`**, nên `parseFilters`
 * **bỏ giá trị lạ TRƯỚC** rồi mới cắt còn giá trị đầu. Hàm này phải đọc y như vậy,
 * nếu không hiển thị và kết quả nói hai điều khác nhau (D-301 → D-303):
 *  - đọc thô rồi lấy phần tử đầu ⇒ `?filter=linhTinh,overSeats` cho chip SÁNG mà
 *    bộ lọc KHÔNG chạy;
 *  - so khớp cả chuỗi ⇒ `?filter=overSeats,linhTinh` cũng vậy.
 */
export function isOverSeatsFilter(filter: string): boolean {
  return csv(filter).filter((v) => v === "overSeats")[0] === "overSeats";
}

/** `?filter=demoOnly` — cùng nhóm single/closedSet với `overSeats`, đọc y cách nhau. */
export function isDemoOnlyFilter(filter: string): boolean {
  return csv(filter).filter((v) => v === "demoOnly")[0] === "demoOnly";
}
