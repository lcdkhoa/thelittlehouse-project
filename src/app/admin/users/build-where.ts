import type { Prisma } from "@prisma/client";

const csv = (v: string) =>
  v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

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
}: {
  q: string;
  role: string;
  status: string;
  tier: string;
  overSeatIds: string[] | null;
}): Prisma.UserWhereInput {
  const roles = csv(role);
  const tiers = csv(tier);
  const statuses = csv(status);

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
  if (statuses.length === 1 && statuses[0] === "active") {
    conditions.push({ OR: [{ banned: false }, { banned: null }] });
  }
  if (statuses.length === 1 && statuses[0] === "banned") {
    conditions.push({ banned: true });
  }

  return {
    ...(overSeatIds ? { id: { in: overSeatIds } } : {}),
    // `.length &&` bắt buộc — `{ in: [] }` khớp 0 dòng chứ không phải "bỏ lọc".
    ...(roles.length ? { role: { in: roles } } : {}),
    ...(tiers.length ? { tier: { in: tiers } } : {}),
    ...(conditions.length ? { AND: conditions } : {}),
  };
}
