import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/class-seats", () => ({ getSeatStatus: vi.fn() }));

import { getAccountTicketData, lastPaidPeriod } from "@/lib/account-ticket";
import { getSeatStatus } from "@/lib/class-seats";

const DAY = 24 * 60 * 60 * 1000;

const createdAt = new Date("2023-05-01T09:30:00.000Z");
const tierStartedAt = new Date("2024-01-15T00:00:00.000Z");

const getSeatStatusMock = vi.mocked(getSeatStatus);
type SeatStatusResult = Awaited<ReturnType<typeof getSeatStatus>>;

function dbUser(overrides: Record<string, unknown> = {}) {
  return {
    role: "teacher",
    tier: "premium",
    tierStartedAt,
    tierExpiresAt: new Date(Date.now() + 30 * DAY),
    createdAt,
    ...overrides,
  };
}

beforeEach(() => {
  resetPrismaMock();
  getSeatStatusMock.mockReset();
  prismaMock.account.count.mockResolvedValue(0);
  prismaMock.plan.findFirst.mockResolvedValue({ name: "Premium" });
});

describe("lastPaidPeriod", () => {
  it("picks the newest PAID order of that plan", async () => {
    prismaMock.order.findFirst.mockResolvedValue({ interval: "YEAR", amount: 1990000 });

    await expect(lastPaidPeriod("u1", "premium")).resolves.toEqual({
      interval: "YEAR",
      amount: 1990000,
    });

    expect(prismaMock.order.findFirst).toHaveBeenCalledWith({
      where: { userId: "u1", planKey: "premium", status: "PAID" },
      orderBy: { createdAt: "desc" },
      select: { interval: true, amount: true },
    });
  });

  it("no matching order gives null period", async () => {
    prismaMock.order.findFirst.mockResolvedValue(null);

    await expect(lastPaidPeriod("u1", "premium")).resolves.toBeNull();
  });

  it("ignores an order with an unrecognised interval", async () => {
    prismaMock.order.findFirst.mockResolvedValue({ interval: "WEEK", amount: 1000 });

    await expect(lastPaidPeriod("u1", "premium")).resolves.toBeNull();
  });
});

describe("getAccountTicketData", () => {
  it("throws when the user does not exist", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);

    await expect(getAccountTicketData("missing", true)).rejects.toThrow("user not found");
  });

  it("expired paid tier reads as free", async () => {
    prismaMock.user.findUnique.mockResolvedValue(
      dbUser({ tierExpiresAt: new Date(Date.now() - 8 * DAY) }),
    );
    getSeatStatusMock.mockResolvedValue({
      accountUsed: 2,
      accountLimit: 5,
    } as unknown as SeatStatusResult);
    prismaMock.account.count.mockResolvedValue(1);

    const data = await getAccountTicketData("t1", true);

    expect(data.planKey).toBe("free");
    expect(data.tierStartedAt).toBeNull();
    expect(data.tierExpiresAt).toBeNull();
    expect(data.period).toBeNull();
    expect(data.seats).toEqual({ used: 2, limit: 5 });
    expect(prismaMock.order.findFirst).not.toHaveBeenCalled();
  });

  it("teacher with billing gets seats and period", async () => {
    prismaMock.user.findUnique.mockResolvedValue(dbUser());
    getSeatStatusMock.mockResolvedValue({
      accountUsed: 3,
      accountLimit: 10,
    } as unknown as SeatStatusResult);
    prismaMock.account.count.mockResolvedValue(1);
    prismaMock.order.findFirst.mockResolvedValue({ interval: "YEAR", amount: 1990000 });

    const data = await getAccountTicketData("t1", true);

    expect(data).toEqual({
      role: "teacher",
      billing: true,
      planKey: "premium",
      planName: "Premium",
      phase: "active",
      tierStartedAt: "2024-01-15T00:00:00.000Z",
      tierExpiresAt: expect.any(String),
      graceEndsAt: expect.any(String),
      renewUrl: "/upgrade?plan=premium&interval=YEAR",
      seats: { used: 3, limit: 10 },
      period: { interval: "YEAR", amount: 1990000 },
      hasPassword: true,
      memberSince: "2023-05-01T09:30:00.000Z",
    });
    expect(getSeatStatusMock).toHaveBeenCalledWith("t1");
    expect(prismaMock.order.findFirst).toHaveBeenCalledWith({
      where: { userId: "t1", planKey: "premium", status: "PAID" },
      orderBy: { createdAt: "desc" },
      select: { interval: true, amount: true },
    });
  });

  it("planName comes from the plan row and falls back to the key", async () => {
    prismaMock.user.findUnique.mockResolvedValue(dbUser());

    prismaMock.plan.findFirst.mockResolvedValueOnce({ name: "Gói Cao Cấp" });
    await expect(getAccountTicketData("t1", false)).resolves.toMatchObject({
      planName: "Gói Cao Cấp",
    });

    prismaMock.plan.findFirst.mockResolvedValueOnce(null);
    await expect(getAccountTicketData("t1", false)).resolves.toMatchObject({
      planName: "premium",
    });

    expect(prismaMock.plan.findFirst).toHaveBeenCalledWith({
      where: { key: "premium" },
      select: { name: true },
    });
  });

  it("student gets no seats and never calls getSeatStatus", async () => {
    prismaMock.user.findUnique.mockResolvedValue(
      dbUser({ role: "student", tier: null, tierStartedAt: null, tierExpiresAt: null }),
    );
    prismaMock.account.count.mockResolvedValue(0);

    const data = await getAccountTicketData("s1", true);

    expect(data.role).toBe("student");
    expect(data.seats).toBeNull();
    expect(data.period).toBeNull();
    expect(data.hasPassword).toBe(false);
    expect(getSeatStatusMock).not.toHaveBeenCalled();
    expect(prismaMock.order.findFirst).not.toHaveBeenCalled();
  });

  it("a null role reads as student", async () => {
    prismaMock.user.findUnique.mockResolvedValue(
      dbUser({ role: null, tier: null, tierStartedAt: null, tierExpiresAt: null }),
    );

    const data = await getAccountTicketData("n1", true);

    expect(data.role).toBe("student");
    expect(data.seats).toBeNull();
    expect(getSeatStatusMock).not.toHaveBeenCalled();
  });

  it("billing off gets no seats and no period", async () => {
    prismaMock.user.findUnique.mockResolvedValue(dbUser());

    const data = await getAccountTicketData("t1", false);

    expect(data.billing).toBe(false);
    expect(data.seats).toBeNull();
    expect(data.period).toBeNull();
    expect(getSeatStatusMock).not.toHaveBeenCalled();
    expect(prismaMock.order.findFirst).not.toHaveBeenCalled();
  });

  it("hasPassword is false without a credential account", async () => {
    prismaMock.user.findUnique.mockResolvedValue(dbUser({ role: "admin" }));
    prismaMock.account.count.mockResolvedValue(0);

    const data = await getAccountTicketData("a1", false);

    expect(data.role).toBe("admin");
    expect(data.hasPassword).toBe(false);
    expect(prismaMock.account.count).toHaveBeenCalledWith({
      where: { userId: "a1", providerId: "credential" },
    });
  });

  it("grace phase (expired 3d ago) returns phase='grace', graceEndsAt=23:59:59.999 VN +7d, and renewUrl with latest PAID order interval", async () => {
    const expiresAt = new Date(Date.now() - 3 * DAY);
    const vnShift = 7 * 60 * 60 * 1000;
    const vnNextDay = new Date(expiresAt.getTime() + 8 * DAY + vnShift);
    const expectedGraceEnd = new Date(
      Date.UTC(vnNextDay.getUTCFullYear(), vnNextDay.getUTCMonth(), vnNextDay.getUTCDate()) -
        vnShift -
        1,
    ).toISOString();
    prismaMock.user.findUnique.mockResolvedValue(
      dbUser({ tier: "premium", tierExpiresAt: expiresAt }),
    );
    getSeatStatusMock.mockResolvedValue({
      accountUsed: 1,
      accountLimit: 60,
    } as unknown as SeatStatusResult);
    prismaMock.order.findFirst.mockResolvedValue({ interval: "YEAR", amount: 990000 });

    const data = await getAccountTicketData("t1", true);

    expect(data).toMatchObject({
      phase: "grace",
      planKey: "premium",
      graceEndsAt: expectedGraceEnd,
      renewUrl: "/upgrade?plan=premium&interval=YEAR",
    });
  });

  it("demo user in grace returns phase='grace' with graceEndsAt=null", async () => {
    const expiresAt = new Date(Date.now() - 3_600_000);
    prismaMock.user.findUnique.mockResolvedValue(
      dbUser({ tier: "ultra", tierExpiresAt: expiresAt, isDemo: true }),
    );
    getSeatStatusMock.mockResolvedValue({
      accountUsed: 0,
      accountLimit: 1000,
    } as unknown as SeatStatusResult);
    prismaMock.order.findFirst.mockResolvedValue(null);

    const data = await getAccountTicketData("t-demo", true);

    expect(data).toMatchObject({
      phase: "grace",
      planKey: "ultra",
      graceEndsAt: null,
    });
  });

  it("active paid plan (30d left) returns phase='active' and free expired (8d ago) returns phase='free' with null renewUrl", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(
      dbUser({ tier: "premium", tierExpiresAt: new Date(Date.now() + 30 * DAY) }),
    );
    getSeatStatusMock.mockResolvedValue({
      accountUsed: 0,
      accountLimit: 60,
    } as unknown as SeatStatusResult);
    prismaMock.order.findFirst.mockResolvedValueOnce(null);

    const activeData = await getAccountTicketData("t1", true);
    expect(activeData).toMatchObject({
      phase: "active",
      renewUrl: "/upgrade?plan=premium&interval=MONTH",
    });

    prismaMock.user.findUnique.mockResolvedValueOnce(
      dbUser({ tier: "premium", tierExpiresAt: new Date(Date.now() - 8 * DAY) }),
    );
    const freeData = await getAccountTicketData("t1", true);
    expect(freeData).toMatchObject({
      phase: "free",
      planKey: "free",
      tierExpiresAt: null,
      graceEndsAt: null,
      renewUrl: null,
      period: null,
    });
  });

  it("paid student looks up latest PAID order for renewUrl while keeping period=null", async () => {
    const expiresAt = new Date(Date.now() + 10 * DAY);
    prismaMock.user.findUnique.mockResolvedValue(
      dbUser({ role: "student", tier: "premium", tierExpiresAt: expiresAt }),
    );
    prismaMock.order.findFirst.mockResolvedValue({ interval: "QUARTER", amount: 270000 });

    const data = await getAccountTicketData("s1", true);

    expect(data).toMatchObject({
      role: "student",
      phase: "active",
      period: null,
      seats: null,
      renewUrl: "/upgrade?plan=premium&interval=QUARTER",
    });
    expect(prismaMock.order.findFirst).toHaveBeenCalledOnce();
  });
});
