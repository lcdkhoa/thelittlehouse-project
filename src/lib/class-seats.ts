import "server-only";
import type { Prisma } from "@prisma/client";
import { FEATURES } from "@/configs/features";
import {
  billingPeriodRange,
  effectiveSeatLimit,
  fitsSeats,
  isOverSeatCap,
} from "@/lib/class-seats-core";
import { DomainError } from "@/lib/domain-error";
import { getLimitForTier } from "@/lib/entitlements";
import { FeatureError } from "@/lib/entitlements-core";
import { prisma } from "@/lib/prisma";
import { effectiveTier } from "@/lib/subscription-core";

/**
 * Đếm ghế và chặn khi hết ghế (§5.1, §5.2).
 *
 * Đây là chỗ DUY NHẤT biết luật §5.3 "cùng một luật, hai lỗi khác nhau — cố ý":
 * học viên nhận 403 trơn (họ không sửa được gói của giáo viên nên upsell là vô
 * nghĩa), giáo viên nhận `FEATURE_LOCKED` kèm `limit`/`current` (họ sửa được nên
 * hiện CTA nâng gói tại chỗ).
 *
 * KHÔNG dùng `requireWithinForTier` vì nó không cộng `bonusSeats`; nhưng ném CÙNG
 * `FeatureError` nên `handleApiError` không phải đổi một dòng. Seats stay
 * excluded from the D-487 admin bypass: a seat cap belongs to the owner's plan
 * even when an admin admits.
 */

type Db = Prisma.TransactionClient | typeof prisma;
export type SeatTx = Db;

/**
 * Ghế đang dùng của một chủ khóa: học viên trong các lớp MANAGED đang **ACTIVE**,
 * trên mọi khóa họ sở hữu.
 *
 * Lớp `ENDED` không tính (đó là cách giáo viên trả ghế về khi hết kỳ) và lớp `OPEN`
 * không tính (học tự do tốn 0 ghế — Đ3: tiền gắn với DỊCH VỤ, không gắn với
 * visibility).
 */
export async function countOwnerSeats(ownerId: string, db: Db = prisma): Promise<number> {
  return db.enrollment.count({
    where: { class: { kind: "MANAGED", status: "ACTIVE", course: { ownerId } } },
  });
}

/**
 * Ghế của một lớp. CHỈ gọi cho lớp MANAGED — lớp OPEN không có trần sĩ số (§5.2),
 * và ghi danh tự do không đi qua bất kỳ phép kiểm sức chứa nào.
 */
export async function countClassSeats(classId: string, db: Db = prisma): Promise<number> {
  return db.enrollment.count({ where: { classId } });
}

export interface SeatStatus {
  accountUsed: number;
  accountLimit: number;
  perClassLimit: number;
  bonusSeats: number;
  bonusExpiresAt: Date | null;
  /** Lượt học viên trong kỳ thanh toán — CHỈ ĐỂ HIỂN THỊ, không chặn (Đ5). */
  periodLearners: number;
  periodFrom: Date;
  periodTo: Date;
}

/**
 * Mọi con số mà `/teach/usage` cần. **Chỉ đọc**: không bao giờ gate, không bao giờ
 * ghi — nếu nó gate thì một màn hình báo cáo sẽ chặn được người dùng.
 */
export async function getSeatStatus(ownerId: string, now: Date = new Date()): Promise<SeatStatus> {
  const owner = await prisma.user.findUnique({
    where: { id: ownerId },
    select: { tier: true, tierExpiresAt: true, bonusSeats: true, bonusSeatsExpiresAt: true },
  });
  const tier = effectiveTier(owner?.tier, owner?.tierExpiresAt, now);
  const bonusSeats = owner?.bonusSeats ?? 0;
  const bonusExpiresAt = owner?.bonusSeatsExpiresAt ?? null;

  // Kỳ thanh toán suy từ đơn PAID gần nhất + `Order.interval` (Đ12). Không dùng
  // lại `periodKey` theo tháng của băng thông — hai thứ đo hai chuyện khác nhau.
  const lastPaid = await prisma.order.findFirst({
    where: { userId: ownerId, status: "PAID" },
    orderBy: { paidAt: "desc" },
    select: { paidAt: true, interval: true },
  });
  const { from, to } = billingPeriodRange(lastPaid?.paidAt, lastPaid?.interval, now);

  const [accountUsed, accountBase, perClassBase, periodRows] = await Promise.all([
    countOwnerSeats(ownerId),
    getLimitForTier(tier, FEATURES.MAX_ACTIVE_STUDENTS),
    getLimitForTier(tier, FEATURES.MAX_STUDENTS_PER_COURSE),
    prisma.classMembership.findMany({
      where: { ownerId, joinedAt: { gte: from, lt: to } },
      select: { userId: true },
      distinct: ["userId"],
    }),
  ]);

  return {
    accountUsed,
    accountLimit: effectiveSeatLimit(accountBase, bonusSeats, bonusExpiresAt, now),
    perClassLimit: effectiveSeatLimit(perClassBase, bonusSeats, bonusExpiresAt, now),
    bonusSeats,
    bonusExpiresAt,
    periodLearners: periodRows.length,
    periodFrom: from,
    periodTo: to,
  };
}

/**
 * Chặn khi không đủ ghế cho CẢ LÔ. Kiểm hai trần: mỗi lớp, rồi tài khoản.
 *
 * **S8 — trần LUÔN giải trên `ownerTier` (tier của CHỦ KHÓA).** Admin bấm cũng
 * không vượt được trần của một giáo viên free: hàm này không có tham số nào cho
 * phép bỏ qua, và `getLimitForTier` hardcode `isAdmin: false`. D-196 ("admin bypass
 * mọi thứ") là về QUYỀN được thao tác, không phải về trần thuộc gói của người khác
 * (D-203/D-219).
 *
 * Khóa mồ côi (`ownerId = null`, do `Course.ownerId onDelete: SetNull`): bỏ phép
 * kiểm trần tài khoản vì không có tài khoản nào để tính, và giữ trần mỗi lớp theo
 * `ownerTier` đã giải — mà `effectiveTier(undefined, …)` trả `"free"` (đã kiểm
 * `subscription-core.ts:110`) nên rơi về 15, không nổ.
 *
 * **Lưu ý về `db`:** hai phép ĐẾM nhận `db` nên chạy trong transaction của người
 * gọi (bắt buộc — đếm ngoài transaction rồi ghi trong đó là đúng cái đua ghế mà
 * `Serializable` tồn tại để chặn). Nhưng `getLimitForTier` cố tình KHÔNG nhận `db`:
 * nó đọc `Plan`/`PlanFeature` qua cache 60s trên client toàn cục, tức một lượt đọc
 * ngoài transaction. Không sai về mặt đúng đắn (nó đọc bảng cấu hình mà transaction
 * không hề chạm), nhưng nó **kéo dài thời gian transaction mở** khi cache lạnh —
 * đúng cái R3 của spec lo. Nếu về sau đo thấy P2034 nhiều, cách sửa là giải sẵn hai
 * trần TRƯỚC khi mở transaction rồi truyền số vào, chứ không phải nới isolation.
 */
export async function assertSeatsAvailable(input: {
  ownerId: string | null;
  ownerTier: string;
  bonusSeats: number;
  bonusExpiresAt: Date | null;
  classId: string;
  /** Learners who newly join the target class — checked against the per-class cap. */
  adding: number;
  /**
   * Learners who newly take an account seat. Defaults to `adding`. A learner moving from
   * another ACTIVE MANAGED class of the same owner already holds a seat, so a move adds 0.
   */
  addingToAccount?: number;
  asStudent: boolean;
  db?: Db;
  now?: Date;
}): Promise<void> {
  const addingToAccount = input.addingToAccount ?? input.adding;
  // Không nhận thêm ai thì không kiểm gì: một tài khoản ĐANG vượt trần vẫn phải
  // sửa được tên lớp, gỡ học viên, kết thúc lớp.
  if (input.adding <= 0 && addingToAccount <= 0) return;

  const db = input.db ?? prisma;
  const now = input.now ?? new Date();

  if (input.adding > 0) {
    const perClassBase = await getLimitForTier(input.ownerTier, FEATURES.MAX_STUDENTS_PER_COURSE);
    const perClassLimit = effectiveSeatLimit(
      perClassBase,
      input.bonusSeats,
      input.bonusExpiresAt,
      now,
    );
    const classUsed = await countClassSeats(input.classId, db);
    if (!fitsSeats(perClassLimit, classUsed, input.adding)) {
      throw seatError(input.asStudent, FEATURES.MAX_STUDENTS_PER_COURSE, perClassLimit, classUsed);
    }
  }

  if (!input.ownerId || addingToAccount <= 0) return;

  const accountBase = await getLimitForTier(input.ownerTier, FEATURES.MAX_ACTIVE_STUDENTS);
  const accountLimit = effectiveSeatLimit(accountBase, input.bonusSeats, input.bonusExpiresAt, now);
  const accountUsed = await countOwnerSeats(input.ownerId, db);
  if (!fitsSeats(accountLimit, accountUsed, addingToAccount)) {
    throw seatError(input.asStudent, FEATURES.MAX_ACTIVE_STUDENTS, accountLimit, accountUsed);
  }
}

/**
 * §5.3 — cùng một luật, hai lỗi, cố ý:
 *   học viên  → `403` trơn, **không** `limit`/`current` nên `handleApiError` không
 *               thể sinh CTA nâng gói. Dùng `DomainError` (zero import) chứ không
 *               `AuthError`: hai loại ra CÙNG một response
 *               (`jsonError(status, message)`), mà `@/lib/auth` sẽ kéo better-auth
 *               + prisma + truy vấn khóa vào một lib chỉ làm việc đếm.
 *   giáo viên → `FeatureError` ⇒ `FEATURE_LOCKED` + `limit`/`current`.
 */
function seatError(asStudent: boolean, feature: string, limit: number, current: number): Error {
  if (asStudent) return new DomainError("CLASS_FULL", 403);
  return new FeatureError(feature, null, {
    message: "You have reached your plan limit",
    limit,
    current,
  });
}

/**
 * S3 — `Serializable` thất bại (`P2034`) phải thành 409, KHÔNG phải 500.
 *
 * `handleApiError` chỉ map `P2025`→404 và `P2002`→409; `P2034` rơi xuống nhánh
 * cuối và thành **HTTP 500**. Hai lượt nhận học viên đồng thời ở HAI KHÓA KHÁC NHAU
 * của cùng một chủ khóa đều đọc-ghi `enrollments` (vì phép đếm trần tài khoản quét
 * qua mọi khóa của họ) ⇒ Postgres SSI abort một cái, và giáo viên nhận 500 dù không
 * làm gì sai.
 *
 * Thử lại đúng MỘT lần: xung đột thật thì lần hai cũng trượt, lặp vô hạn chỉ giữ
 * connection của pool. Lỗi khác được ném nguyên — đặc biệt là `FeatureError` hết
 * ghế, không được để retry che mất nó.
 */
export async function withSerializableRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isSerializationFailure(err)) throw err;
    try {
      return await fn();
    } catch (retryErr) {
      if (!isSerializationFailure(retryErr)) throw retryErr;
      throw new DomainError("CLASS_WRITE_CONFLICT", 409);
    }
  }
}

function isSerializationFailure(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === "P2034";
}

async function sumSeatsByOwner(ownerFilter?: { in: string[] }): Promise<Map<string, number>> {
  const classWhere = ownerFilter
    ? { kind: "MANAGED" as const, status: "ACTIVE" as const, course: { ownerId: ownerFilter } }
    : { kind: "MANAGED" as const, status: "ACTIVE" as const };
  const byClass = await prisma.enrollment.groupBy({
    by: ["classId"],
    where: { class: classWhere },
    _count: { _all: true },
  });
  if (byClass.length === 0) return new Map();

  const classes = await prisma.class.findMany({
    where: { id: { in: byClass.map((r) => r.classId) } },
    select: { id: true, course: { select: { ownerId: true } } },
  });
  const ownerOf = new Map(classes.map((c) => [c.id, c.course.ownerId]));

  const usedByOwner = new Map<string, number>();
  for (const row of byClass) {
    const ownerId = ownerOf.get(row.classId);
    if (!ownerId) continue;
    usedByOwner.set(ownerId, (usedByOwner.get(ownerId) ?? 0) + row._count._all);
  }
  return usedByOwner;
}

/** Số học sinh chiếm ghế (lớp MANAGED + ACTIVE) theo chủ khoá. ownerIds rỗng ⇒ Map rỗng, không query. */
export async function countSeatsByOwner(ownerIds: string[]): Promise<Map<string, number>> {
  if (ownerIds.length === 0) return new Map();
  return sumSeatsByOwner({ in: [...new Set(ownerIds)] });
}

/**
 * Owner IDs currently over their account seat cap (§13.8 luật 5).
 * Compute for ALL owners first — never filter after paging a page of users.
 */
export async function listOverSeatOwnerIds(now: Date = new Date()): Promise<string[]> {
  const usedByOwner = await sumSeatsByOwner();
  const ownerIds = [...usedByOwner.keys()];
  if (ownerIds.length === 0) return [];

  const owners = await prisma.user.findMany({
    where: { id: { in: ownerIds } },
    select: {
      id: true,
      tier: true,
      tierExpiresAt: true,
      bonusSeats: true,
      bonusSeatsExpiresAt: true,
    },
  });

  const planLimitByTier = new Map<string, number>();
  const over: string[] = [];
  for (const o of owners) {
    const tier = effectiveTier(o.tier, o.tierExpiresAt, now);
    let planLimit = planLimitByTier.get(tier);
    if (planLimit === undefined) {
      planLimit = await getLimitForTier(tier, FEATURES.MAX_ACTIVE_STUDENTS);
      planLimitByTier.set(tier, planLimit);
    }
    const used = usedByOwner.get(o.id) ?? 0;
    if (isOverSeatCap(used, planLimit, o.bonusSeats, o.bonusSeatsExpiresAt, now)) {
      over.push(o.id);
    }
  }
  return over;
}
