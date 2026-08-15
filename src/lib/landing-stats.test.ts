import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    category: { count: vi.fn() },
    planFeature: { findFirst: vi.fn() },
  },
}));

import { getLandingStats, LANDING_STATS_FALLBACK, planSeatCap } from "./landing-stats";
import { prisma } from "@/lib/prisma";
import { COURSE_LEVELS } from "@/lib/validation";

const mockedCount = vi.mocked(prisma.category.count);
const mockedFeature = vi.mocked(prisma.planFeature.findFirst);

beforeEach(() => {
  vi.clearAllMocks();
  mockedCount.mockResolvedValue(20 as never);
  mockedFeature.mockResolvedValue({ value: "15" } as never);
});

describe("getLandingStats", () => {
  it("counts subjects from the database rather than quoting a number", async () => {
    mockedCount.mockResolvedValue(31 as never);
    expect((await getLandingStats()).subjectCount).toBe(31);
  });

  it("takes the level count from the canonical list, not a literal", async () => {
    // Nếu ai đó thêm một cấp học vào `COURSE_LEVELS`, con số trên landing phải
    // đi theo. Viết cứng "6" là cách nó lệch mà không ai biết.
    expect((await getLandingStats()).levelCount).toBe(COURSE_LEVELS.length);
  });

  it("reads the free-tier student cap from the live plan data", async () => {
    mockedFeature.mockResolvedValue({ value: "25" } as never);
    expect((await getLandingStats()).freeStudentCap).toBe(25);
  });

  it("asks for the free plan's max_active_students, not some other plan or feature", async () => {
    await getLandingStats();
    const where = mockedFeature.mock.calls[0][0]?.where as Record<string, unknown>;
    expect(JSON.stringify(where)).toContain("max_active_students");
    expect(JSON.stringify(where)).toContain("free");
  });

  it("falls back instead of throwing when the database is unreachable", async () => {
    // `page.tsx` đã theo khuôn "landing rỗng còn hơn landing sập"; ba con số
    // marketing không đáng để cả trang chủ trả 500.
    mockedCount.mockRejectedValue(new Error("db down"));
    await expect(getLandingStats()).resolves.toEqual(LANDING_STATS_FALLBACK);
  });

  it.each([
    ["a missing row", null],
    ["a non-numeric value", { value: "không giới hạn" }],
    ["an empty value", { value: "" }],
    ["a negative value", { value: "-5" }],
    ["a null value", { value: null }],
  ])("falls back to the seeded cap for %s", async (_label, row) => {
    mockedFeature.mockResolvedValue(row as never);
    const stats = await getLandingStats();
    expect(stats.freeStudentCap).toBe(LANDING_STATS_FALLBACK.freeStudentCap);
    // Chỉ con số hỏng mới rơi về fallback — hai con số kia vẫn phải thật.
    expect(stats.subjectCount).toBe(20);
  });

  it("never advertises a subject count of zero — an empty catalog says nothing true", async () => {
    mockedCount.mockResolvedValue(0 as never);
    expect((await getLandingStats()).subjectCount).toBe(LANDING_STATS_FALLBACK.subjectCount);
  });
});

describe("planSeatCap", () => {
  it("reads the seat count out of an enabled cell", () => {
    expect(planSeatCap({ value: "60", enabled: true })).toBe(60);
  });

  it("says nothing when the plan does not have the feature at all", () => {
    // `enabled: false` = gói KHÔNG có tính năng. In số của nó là quảng cáo
    // thứ người mua sẽ không nhận được.
    expect(planSeatCap({ value: "60", enabled: false })).toBeNull();
  });

  it("says nothing when the plan is missing from the query result", () => {
    expect(planSeatCap(undefined)).toBeNull();
  });

  it.each([
    ["a null value", null],
    ["an empty value", ""],
    ["a non-numeric value", "không giới hạn"],
    ["a negative value", "-5"],
    ["zero", "0"],
  ])("says nothing for %s", (_label, value) => {
    expect(planSeatCap({ value, enabled: true })).toBeNull();
  });
});
