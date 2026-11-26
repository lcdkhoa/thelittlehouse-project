import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/entitlements", () => ({ getLimitForTier: vi.fn() }));

import { getLimitForTier } from "@/lib/entitlements";
import { DomainError } from "@/lib/domain-error";
import { FeatureError } from "@/lib/entitlements-core";
import {
  assertSeatsAvailable,
  countClassSeats,
  countOwnerSeats,
  countSeatsByOwner,
  getSeatStatus,
  listOverSeatOwnerIds,
  withSerializableRetry,
} from "./class-seats";

const base = {
  ownerId: "own1",
  ownerTier: "premium",
  bonusSeats: 0,
  bonusExpiresAt: null,
  classId: "cls1",
  adding: 1,
  asStudent: false,
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(getLimitForTier).mockResolvedValue(60);
});

describe("countOwnerSeats", () => {
  it("chỉ đếm ghi danh trong lớp MANAGED đang ACTIVE của chính chủ khóa", async () => {
    prismaMock.enrollment.count.mockResolvedValue(7);

    expect(await countOwnerSeats("own1")).toBe(7);
    expect(prismaMock.enrollment.count).toHaveBeenCalledWith({
      where: { class: { kind: "MANAGED", status: "ACTIVE", course: { ownerId: "own1" } } },
    });
  });
});

describe("countClassSeats", () => {
  it("đếm mọi ghi danh của lớp", async () => {
    prismaMock.enrollment.count.mockResolvedValue(3);

    expect(await countClassSeats("cls1")).toBe(3);
    expect(prismaMock.enrollment.count).toHaveBeenCalledWith({ where: { classId: "cls1" } });
  });
});

describe("assertSeatsAvailable", () => {
  it("còn ghế cả hai trần ⇒ đi qua", async () => {
    prismaMock.enrollment.count.mockResolvedValue(5);
    await expect(assertSeatsAvailable(base)).resolves.toBeUndefined();
  });

  it("GIÁO VIÊN chạm trần MỖI LỚP ⇒ FeatureError kèm limit/current", async () => {
    prismaMock.enrollment.count.mockResolvedValue(60);

    const err = await assertSeatsAvailable(base).catch((e) => e);
    expect(err).toBeInstanceOf(FeatureError);
    expect(err.limit).toBe(60);
    expect(err.current).toBe(60);
    expect(err.feature).toBe("max_students_per_course");
  });

  it("GIÁO VIÊN chạm trần TÀI KHOẢN ⇒ FeatureError trên đúng key tài khoản", async () => {
    // ghế lớp còn (1), ghế tài khoản hết (60)
    prismaMock.enrollment.count.mockResolvedValueOnce(1).mockResolvedValueOnce(60);

    const err = await assertSeatsAvailable(base).catch((e) => e);
    expect(err).toBeInstanceOf(FeatureError);
    expect(err.feature).toBe("max_active_students");
    expect(err.limit).toBe(60);
    expect(err.current).toBe(60);
  });

  it("HỌC VIÊN chạm trần ⇒ 403 TRƠN, KHÔNG upsell (không phải FeatureError)", async () => {
    prismaMock.enrollment.count.mockResolvedValue(60);

    const err = await assertSeatsAvailable({ ...base, asStudent: true }).catch((e) => e);
    expect(err).toBeInstanceOf(DomainError);
    expect(err).not.toBeInstanceOf(FeatureError);
    expect(err.status).toBe(403);
    expect(err.message).toBe("CLASS_FULL");
    // Không có limit/current ⇒ handleApiError không thể sinh CTA nâng gói.
    expect(err.limit).toBeUndefined();
  });

  it("cả lô không vừa ⇒ chặn cả lô (adding=5, còn 3 ghế)", async () => {
    prismaMock.enrollment.count.mockResolvedValue(57);
    await expect(assertSeatsAvailable({ ...base, adding: 5 })).rejects.toBeInstanceOf(FeatureError);
  });

  it("cả lô vừa khít ⇒ đi qua (adding=5, còn đúng 5 ghế)", async () => {
    prismaMock.enrollment.count.mockResolvedValue(55);
    await expect(assertSeatsAvailable({ ...base, adding: 5 })).resolves.toBeUndefined();
  });

  it("adding=0 không bao giờ chặn, dù đang vượt trần — và không truy vấn gì", async () => {
    prismaMock.enrollment.count.mockResolvedValue(500);

    await expect(assertSeatsAvailable({ ...base, adding: 0 })).resolves.toBeUndefined();
    expect(prismaMock.enrollment.count).not.toHaveBeenCalled();
    expect(getLimitForTier).not.toHaveBeenCalled();
  });

  it("ngoại lệ ghế còn hạn nới CẢ HAI trần", async () => {
    prismaMock.enrollment.count.mockResolvedValue(60);

    await expect(
      assertSeatsAvailable({
        ...base,
        bonusSeats: 40,
        bonusExpiresAt: new Date(Date.now() + 86_400_000),
      }),
    ).resolves.toBeUndefined();
  });

  it("ngoại lệ ghế HẾT HẠN thì chặn lại — nhưng không đuổi ai (chỉ chặn nhận thêm)", async () => {
    prismaMock.enrollment.count.mockResolvedValue(60);

    await expect(
      assertSeatsAvailable({
        ...base,
        bonusSeats: 40,
        bonusExpiresAt: new Date(Date.now() - 86_400_000),
      }),
    ).rejects.toBeInstanceOf(FeatureError);
  });

  it("S8: trần LUÔN giải trên tier CHỦ KHÓA — không có tham số nào cho admin vượt", async () => {
    prismaMock.enrollment.count.mockResolvedValue(20);
    vi.mocked(getLimitForTier).mockResolvedValue(15); // free

    await expect(assertSeatsAvailable({ ...base, ownerTier: "free" })).rejects.toBeInstanceOf(
      FeatureError,
    );
    expect(getLimitForTier).toHaveBeenCalledWith("free", "max_students_per_course");
  });

  it("khóa mồ côi (ownerId null) ⇒ bỏ trần tài khoản, giữ trần mỗi lớp", async () => {
    prismaMock.enrollment.count.mockResolvedValue(0);

    await expect(
      assertSeatsAvailable({ ...base, ownerId: null, ownerTier: "free" }),
    ).resolves.toBeUndefined();
    // Chỉ một lượt đếm (ghế lớp); không đếm ghế tài khoản khi không có chủ.
    expect(prismaMock.enrollment.count).toHaveBeenCalledTimes(1);
  });

  it("dùng client transaction được truyền vào (db) thay cho prisma toàn cục", async () => {
    const tx = { enrollment: { count: vi.fn().mockResolvedValue(1) } };
    await assertSeatsAvailable({ ...base, db: tx as never });

    expect(tx.enrollment.count).toHaveBeenCalledTimes(2); // lớp + tài khoản
    expect(prismaMock.enrollment.count).not.toHaveBeenCalled();
  });

  it("P3-8: chuyển giữa hai lớp ACTIVE của cùng chủ (addingToAccount 0) ⇒ tài khoản ĐẦY vẫn đi qua", async () => {
    // First count = class seats (5/60), second would be account seats (60/60).
    prismaMock.enrollment.count.mockResolvedValueOnce(5).mockResolvedValueOnce(60);
    await expect(
      assertSeatsAvailable({ ...base, adding: 1, addingToAccount: 0 }),
    ).resolves.toBeUndefined();
  });

  it("P3-8: addingToAccount mặc định bằng adding ⇒ tài khoản ĐẦY thì chặn", async () => {
    prismaMock.enrollment.count.mockResolvedValueOnce(5).mockResolvedValueOnce(60);
    await expect(assertSeatsAvailable({ ...base, adding: 1 })).rejects.toBeInstanceOf(FeatureError);
  });

  it("P3-8: trần LỚP vẫn chặn khi chuyển lớp (lớp đích đầy)", async () => {
    prismaMock.enrollment.count.mockResolvedValueOnce(60);
    const err = await assertSeatsAvailable({ ...base, adding: 1, addingToAccount: 0 }).catch(
      (e) => e,
    );
    expect(err).toBeInstanceOf(FeatureError);
  });
});

describe("getSeatStatus", () => {
  beforeEach(() => {
    prismaMock.user.findUnique.mockResolvedValue({
      tier: "premium",
      tierExpiresAt: new Date("2027-01-01"),
      bonusSeats: 0,
      bonusSeatsExpiresAt: null,
    });
    prismaMock.order.findFirst.mockResolvedValue(null);
    prismaMock.enrollment.count.mockResolvedValue(7);
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }, { userId: "u2" }]);
  });

  it("trả ghế đang dùng, hai trần, và lượt trong kỳ", async () => {
    const s = await getSeatStatus("own1", new Date("2026-07-30T10:00:00Z"));

    expect(s.accountUsed).toBe(7);
    expect(s.accountLimit).toBe(60);
    expect(s.perClassLimit).toBe(60);
    expect(s.periodLearners).toBe(2);
  });

  it("chưa có đơn PAID ⇒ kỳ là năm dương lịch", async () => {
    const s = await getSeatStatus("own1", new Date("2026-07-30T10:00:00Z"));

    expect(s.periodFrom.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(s.periodTo.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it("lượt trong kỳ đếm DISTINCT userId trong ClassMembership của chủ khóa", async () => {
    await getSeatStatus("own1", new Date("2026-07-30T10:00:00Z"));

    expect(prismaMock.classMembership.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ distinct: ["userId"] }),
    );
    const arg = prismaMock.classMembership.findMany.mock.calls[0][0];
    expect(arg.where.ownerId).toBe("own1");
  });

  it("tier đã hết hạn ⇒ giải về free (trần nhỏ hơn)", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      tier: "premium",
      tierExpiresAt: new Date("2026-01-01"),
      bonusSeats: 0,
      bonusSeatsExpiresAt: null,
    });
    vi.mocked(getLimitForTier).mockResolvedValue(15);

    await getSeatStatus("own1", new Date("2026-07-30T10:00:00Z"));
    expect(getLimitForTier).toHaveBeenCalledWith("free", expect.any(String));
  });

  it("chủ khóa không tồn tại ⇒ free, không nổ", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    vi.mocked(getLimitForTier).mockResolvedValue(15);

    const s = await getSeatStatus("own1", new Date("2026-07-30T10:00:00Z"));
    expect(s.accountLimit).toBe(15);
    expect(s.bonusSeats).toBe(0);
  });

  it("ngoại lệ còn hạn được cộng vào CẢ HAI trần và trả kèm ngày hết hạn", async () => {
    const exp = new Date("2026-09-30T00:00:00Z");
    prismaMock.user.findUnique.mockResolvedValue({
      tier: "premium",
      tierExpiresAt: new Date("2027-01-01"),
      bonusSeats: 40,
      bonusSeatsExpiresAt: exp,
    });

    const s = await getSeatStatus("own1", new Date("2026-07-30T10:00:00Z"));
    expect(s.accountLimit).toBe(100);
    expect(s.perClassLimit).toBe(100);
    expect(s.bonusSeats).toBe(40);
    expect(s.bonusExpiresAt).toEqual(exp);
  });
});

describe("withSerializableRetry (S3)", () => {
  const p2034 = () => Object.assign(new Error("write conflict"), { code: "P2034" });

  it("thử lại một lần khi P2034 rồi thành công", async () => {
    const fn = vi.fn().mockRejectedValueOnce(p2034()).mockResolvedValueOnce("ok");

    expect(await withSerializableRetry(fn)).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("P2034 hai lần liên tiếp ⇒ 409, KHÔNG phải 500", async () => {
    const fn = vi.fn().mockRejectedValue(p2034());

    const err = await withSerializableRetry(fn).catch((e) => e);
    expect(err).toBeInstanceOf(DomainError);
    expect(err.status).toBe(409);
    expect(err.message).toBe("CLASS_WRITE_CONFLICT");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("lỗi khác KHÔNG thử lại, ném nguyên (không che mất FeatureError hết ghế)", async () => {
    const boom = new FeatureError("max_students_per_course", null, { limit: 60, current: 60 });
    const fn = vi.fn().mockRejectedValue(boom);

    await expect(withSerializableRetry(fn)).rejects.toBe(boom);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("không có lỗi thì gọi đúng một lần", async () => {
    const fn = vi.fn().mockResolvedValue(1);
    await withSerializableRetry(fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe("listOverSeatOwnerIds", () => {
  const NOW = new Date("2026-07-30T10:00:00Z");

  it("free 15 với 20 ghế ⇒ có trong danh sách; ultra 400 với 20 ⇒ không", async () => {
    prismaMock.enrollment.groupBy.mockResolvedValue([
      { classId: "c-free", _count: { _all: 20 } },
      { classId: "c-ultra", _count: { _all: 20 } },
    ] as never);
    prismaMock.class.findMany.mockResolvedValue([
      { id: "c-free", course: { ownerId: "own-free" } },
      { id: "c-ultra", course: { ownerId: "own-ultra" } },
    ] as never);
    prismaMock.user.findMany.mockResolvedValue([
      {
        id: "own-free",
        tier: "free",
        tierExpiresAt: null,
        bonusSeats: 0,
        bonusSeatsExpiresAt: null,
      },
      {
        id: "own-ultra",
        tier: "ultra",
        tierExpiresAt: null,
        bonusSeats: 0,
        bonusSeatsExpiresAt: null,
      },
    ] as never);
    vi.mocked(getLimitForTier).mockImplementation(async (tier) => (tier === "ultra" ? 400 : 15));

    expect(await listOverSeatOwnerIds(NOW)).toEqual(["own-free"]);
  });

  it("bonus còn hạn đủ bù ⇒ không vượt; hết hạn ⇒ vượt", async () => {
    prismaMock.enrollment.groupBy.mockResolvedValue([
      { classId: "c1", _count: { _all: 20 } },
    ] as never);
    prismaMock.class.findMany.mockResolvedValue([
      { id: "c1", course: { ownerId: "own1" } },
    ] as never);
    vi.mocked(getLimitForTier).mockResolvedValue(15);

    prismaMock.user.findMany.mockResolvedValueOnce([
      {
        id: "own1",
        tier: "free",
        tierExpiresAt: null,
        bonusSeats: 10,
        bonusSeatsExpiresAt: new Date("2099-01-01"),
      },
    ] as never);
    expect(await listOverSeatOwnerIds(NOW)).toEqual([]);

    prismaMock.user.findMany.mockResolvedValueOnce([
      {
        id: "own1",
        tier: "free",
        tierExpiresAt: null,
        bonusSeats: 10,
        bonusSeatsExpiresAt: new Date("2020-01-01"),
      },
    ] as never);
    expect(await listOverSeatOwnerIds(NOW)).toEqual(["own1"]);
  });
});

describe("countSeatsByOwner", () => {
  it("returns an empty Map without querying when ownerIds is empty", async () => {
    const res = await countSeatsByOwner([]);
    expect(res).toEqual(new Map());
    expect(prismaMock.enrollment.groupBy).not.toHaveBeenCalled();
  });

  it("sums MANAGED ACTIVE seats per owner across classes", async () => {
    prismaMock.enrollment.groupBy.mockResolvedValueOnce([
      { classId: "c1", _count: { _all: 3 } },
      { classId: "c2", _count: { _all: 2 } },
      { classId: "c3", _count: { _all: 4 } },
    ] as never);
    prismaMock.class.findMany.mockResolvedValueOnce([
      { id: "c1", course: { ownerId: "A" } },
      { id: "c2", course: { ownerId: "A" } },
      { id: "c3", course: { ownerId: "B" } },
    ] as never);

    const res = await countSeatsByOwner(["A", "B"]);

    expect(res).toEqual(
      new Map([
        ["A", 5],
        ["B", 4],
      ]),
    );
    expect(prismaMock.enrollment.groupBy).toHaveBeenCalledWith({
      by: ["classId"],
      where: {
        class: { kind: "MANAGED", status: "ACTIVE", course: { ownerId: { in: ["A", "B"] } } },
      },
      _count: { _all: true },
    });
  });
});
