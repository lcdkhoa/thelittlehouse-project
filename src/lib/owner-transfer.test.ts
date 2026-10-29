import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

vi.mock("@/lib/entitlements", () => ({
  getLimitForTier: vi.fn(async () => 100),
  hasFeatureForTier: vi.fn(async () => true),
}));

vi.mock("@/lib/class-seats", () => ({
  countOwnerSeats: vi.fn(async () => 0),
}));

vi.mock("@/lib/subscription-core", () => ({
  effectiveTier: vi.fn(() => "premium"),
}));

vi.mock("@/lib/media-storage", () => ({
  usedBytesForOwner: vi.fn(async () => 0),
}));

import { FEATURES } from "@/configs/features";
import { courseDefaultsFromOwner, normalizeCourseSettings } from "@/lib/course-settings";
import { countOwnerSeats } from "@/lib/class-seats";
import { getLimitForTier, hasFeatureForTier } from "@/lib/entitlements";
import { usedBytesForOwner } from "@/lib/media-storage";
import {
  acceptOwnerTransfer,
  collectFacts,
  evaluateForCourse,
  getCooldown,
  resolveRecipient,
} from "./owner-transfer";
import { INTERACTIVE_CLASSIFICATION_TYPES, TRANSFER_COOLDOWN_MS } from "./owner-transfer-core";

const mockedGetLimit = vi.mocked(getLimitForTier);
const mockedHasFeature = vi.mocked(hasFeatureForTier);

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedGetLimit.mockResolvedValue(100);
  mockedHasFeature.mockResolvedValue(true);
  vi.mocked(usedBytesForOwner).mockResolvedValue(0);
  // Đường accept nay đọc bài học (để biết video/âm thanh nào khoá học còn dùng)
  // và đổi chủ cả tệp đính kèm — mặc định rỗng cho mọi test cũ.
  prismaMock.lesson.findMany.mockResolvedValue([]);
  prismaMock.lessonAttachment.updateMany.mockResolvedValue({ count: 0 });
  prismaMock.lessonAttachment.aggregate.mockResolvedValue({ _sum: { sizeBytes: 0 } });
});

describe("resolveRecipient", () => {
  it("returns NOT_TEACHER when the user is missing, not a teacher, banned, or unverified", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(null);
    expect(await resolveRecipient("a@x.com")).toEqual({ ok: false, code: "NOT_TEACHER" });

    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: "u1",
      email: "a@x.com",
      name: "A",
      role: "admin",
      banned: false,
      emailVerified: true,
      tier: "ultra",
      tierExpiresAt: null,
      themePreset: null,
      brandId: null,
    });
    expect(await resolveRecipient("a@x.com")).toEqual({ ok: false, code: "NOT_TEACHER" });

    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: "u1",
      email: "a@x.com",
      name: "A",
      role: "teacher",
      banned: true,
      emailVerified: true,
      tier: null,
      tierExpiresAt: null,
      themePreset: null,
      brandId: null,
    });
    expect(await resolveRecipient("a@x.com")).toEqual({ ok: false, code: "NOT_TEACHER" });

    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: "u1",
      email: "a@x.com",
      name: "A",
      role: "teacher",
      banned: false,
      emailVerified: false,
      tier: null,
      tierExpiresAt: null,
      themePreset: null,
      brandId: null,
    });
    expect(await resolveRecipient("a@x.com")).toEqual({ ok: false, code: "NOT_TEACHER" });
  });

  it("returns the teacher profile without role/banned/emailVerified fields", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t1",
      email: "t@x.com",
      name: "Tara",
      role: "teacher",
      banned: false,
      emailVerified: true,
      tier: "premium",
      tierExpiresAt: null,
      themePreset: "pine",
      brandId: "nha-nho",
    });
    const result = await resolveRecipient("t@x.com");
    expect(result).toEqual({
      ok: true,
      user: {
        id: "t1",
        email: "t@x.com",
        name: "Tara",
        tier: "premium",
        tierExpiresAt: null,
        themePreset: "pine",
        brandId: "nha-nho",
      },
    });
  });
});

describe("getCooldown", () => {
  it("is not blocked when the course has never had an ACCEPTED transfer", async () => {
    prismaMock.courseOwnerTransfer.findFirst.mockResolvedValue(null);
    expect(await getCooldown("c1")).toEqual({
      blocked: false,
      availableAt: null,
      lastFromUserId: null,
    });
  });

  it("is blocked inside the cooldown window and exposes the previous owner", async () => {
    const respondedAt = new Date(Date.now() - 60_000);
    prismaMock.courseOwnerTransfer.findFirst.mockResolvedValue({
      respondedAt,
      fromUserId: "old-owner",
    });
    const result = await getCooldown("c1");
    expect(result.blocked).toBe(true);
    expect(result.lastFromUserId).toBe("old-owner");
    expect(result.availableAt?.getTime()).toBe(respondedAt.getTime() + TRANSFER_COOLDOWN_MS);
  });

  it("is not blocked after the cooldown window", async () => {
    const respondedAt = new Date(Date.now() - TRANSFER_COOLDOWN_MS - 1_000);
    prismaMock.courseOwnerTransfer.findFirst.mockResolvedValue({
      respondedAt,
      fromUserId: "old-owner",
    });
    const result = await getCooldown("c1");
    expect(result.blocked).toBe(false);
    expect(result.availableAt?.getTime()).toBe(respondedAt.getTime() + TRANSFER_COOLDOWN_MS);
  });
});

describe("evaluateForCourse / collectAdvancedContent (C-10b)", () => {
  it("counts ORDERING with CLASSIFICATION under interactiveClassification", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      visibility: "PUBLIC",
      seriesId: null,
      shareToken: null,
      ownerId: "o1",
      owner: { themePreset: null },
      certConfig: null,
    });
    prismaMock.enrollment.count.mockResolvedValue(0);
    prismaMock.class.findMany.mockResolvedValue([]);
    prismaMock.courseTeacher.count.mockResolvedValue(0);
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 0 } });
    prismaMock.module.count.mockResolvedValue(0);
    prismaMock.section.count.mockResolvedValue(0);
    prismaMock.lesson.count.mockResolvedValue(0);
    prismaMock.classScheduleOverride.count.mockResolvedValue(0);
    prismaMock.courseSetting.findUnique.mockResolvedValue(null);
    prismaMock.course.count.mockResolvedValue(0);
    prismaMock.courseTeacher.findUnique.mockResolvedValue(null);
    prismaMock.quiz.count.mockResolvedValue(0);
    // media, chart, classification|ordering, group — four question.count calls
    prismaMock.question.count
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(0);

    const evaluation = await evaluateForCourse(
      "c1",
      { id: "t2", tier: "free", tierExpiresAt: null, themePreset: null },
      true,
    );
    expect(evaluation).not.toBeNull();

    const typeFilters = prismaMock.question.count.mock.calls.map(
      (call: [{ where?: { type?: unknown } }]) => call[0]?.where?.type,
    );
    expect(typeFilters).toContainEqual({ in: [...INTERACTIVE_CLASSIFICATION_TYPES] });
    expect(typeFilters).not.toContain("CLASSIFICATION");
  });
});

// ── Kế toán dung lượng khi chuyển chủ (spec 2026-08-08 §8.1) ─────────────────
describe("collectFacts — kế toán dung lượng & thùng rác", () => {
  const recipient = { id: "t2", tier: "premium", tierExpiresAt: null, themePreset: null };

  it("mediaBytes của khoá học KHÔNG tính tệp trong thùng rác của chủ cũ", async () => {
    stubCollectFactsBasics();
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 100 } });

    const facts = await collectFacts(prismaMock as never, "c1", recipient, true);

    expect(prismaMock.mediaAsset.aggregate).toHaveBeenCalledWith({
      where: { courseId: "c1", status: { not: "FAILED" }, deletedAt: null },
      _sum: { sizeBytes: true },
    });
    expect(facts?.course.mediaBytes).toBe(100);
  });

  it("mediaBytes CÓ cộng tệp đính kèm — chúng đi theo khoá học và ăn quota người nhận", async () => {
    stubCollectFactsBasics();
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 100 } });
    prismaMock.lessonAttachment.aggregate.mockResolvedValue({ _sum: { sizeBytes: 25 } });

    const facts = await collectFacts(prismaMock as never, "c1", recipient, true);

    expect(prismaMock.lessonAttachment.aggregate).toHaveBeenCalledWith({
      where: { courseId: "c1" },
      _sum: { sizeBytes: true },
    });
    expect(facts?.course.mediaBytes).toBe(125);
  });

  it("usedBytes của người nhận đi qua usedBytesForOwner nên KHỚP cổng chặn upload", async () => {
    stubCollectFactsBasics();
    vi.mocked(usedBytesForOwner).mockResolvedValue(777);

    const facts = await collectFacts(prismaMock as never, "c1", recipient, true);

    expect(usedBytesForOwner).toHaveBeenCalledWith("t2");
    expect(facts?.recipient.usedBytes).toBe(777);
  });
});

const ownerAppearanceRow = {
  bgType: "color",
  bgColor: "#ffeedd",
  bgImage: null,
  fontScale: 120,
  contentWidth: "wide",
  focusMode: true,
  hideWidgets: true,
};

function stubCollectFactsBasics(over?: {
  visibility?: "DRAFT" | "PRIVATE" | "PUBLIC";
  enrollmentCount?: number;
  certEnabled?: boolean;
  certHasIssuer?: boolean;
  shareToken?: string | null;
  keepAsCoTeacher?: boolean;
  ownerSettings?: typeof ownerAppearanceRow | null;
}) {
  const certIssuer = over?.certHasIssuer ?? over?.certEnabled ?? false;
  prismaMock.course.findUnique.mockResolvedValue({
    visibility: over?.visibility ?? "PUBLIC",
    seriesId: null,
    shareToken: over?.shareToken === undefined ? null : over.shareToken,
    ownerId: "u-owner",
    owner: { themePreset: null },
    certConfig:
      over?.certEnabled || certIssuer
        ? {
            enabled: over?.certEnabled ?? false,
            issuerName: certIssuer ? "Old Owner" : null,
            issuerTitle: certIssuer ? "Teacher" : null,
            signatureKey: certIssuer ? "sig-key" : null,
            logoKey: certIssuer ? "logo-key" : null,
          }
        : null,
  });
  prismaMock.enrollment.count.mockResolvedValue(over?.enrollmentCount ?? 0);
  prismaMock.class.findMany.mockResolvedValue([]);
  vi.mocked(countOwnerSeats).mockResolvedValue(0);
  prismaMock.courseTeacher.count.mockResolvedValue(0);
  prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 0 } });
  prismaMock.lessonAttachment.aggregate.mockResolvedValue({ _sum: { sizeBytes: 0 } });
  prismaMock.module.count.mockResolvedValue(0);
  // Khoá cấp nhóm / bài (D-410) cũng được đếm vào hasModuleLock.
  prismaMock.section.count.mockResolvedValue(0);
  prismaMock.lesson.count.mockResolvedValue(0);
  prismaMock.classScheduleOverride.count.mockResolvedValue(0);
  const settings = over?.ownerSettings === undefined ? null : over.ownerSettings;
  prismaMock.courseSetting.findUnique.mockResolvedValue(settings);
  prismaMock.course.count.mockResolvedValue(0);
  prismaMock.courseTeacher.findUnique.mockResolvedValue(null);
  prismaMock.quiz.count.mockResolvedValue(0);
  prismaMock.question.count.mockResolvedValue(0);
}

function stubAcceptSuccessMocks() {
  prismaMock.course.update.mockResolvedValue({});
  prismaMock.mediaAsset.updateMany.mockResolvedValue({ count: 0 });
  prismaMock.courseSetting.upsert.mockResolvedValue({});
  prismaMock.courseCertConfig.updateMany.mockResolvedValue({ count: 0 });
  prismaMock.courseTeacher.deleteMany.mockResolvedValue({ count: 0 });
  prismaMock.courseOwnerTransfer.update.mockResolvedValue({});
  prismaMock.adminAuditLog.create.mockResolvedValue({});
}

describe("acceptOwnerTransfer", () => {
  const actor = { id: "t2", email: "t2@x.com" };

  function pendingRow(over?: { status?: string; ownerId?: string; keepAsCoTeacher?: boolean }) {
    return {
      id: "tr1",
      courseId: "c1",
      fromUserId: "u-owner",
      toUserId: "t2",
      status: over?.status ?? "PENDING",
      keepAsCoTeacher: over?.keepAsCoTeacher ?? true,
      course: {
        title: "Khóa A",
        ownerId: over?.ownerId ?? "u-owner",
        visibility: "PUBLIC" as const,
      },
    };
  }

  it("returns NOT_FOUND / NOT_INVITEE / ALREADY_RESPONDED / OWNER_CHANGED early", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValueOnce(null);
    expect(await acceptOwnerTransfer("tr1", actor)).toEqual({
      ok: false,
      status: 404,
      code: "NOT_FOUND",
    });

    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValueOnce(
      pendingRow({ status: "PENDING" }),
    );
    expect(await acceptOwnerTransfer("tr1", { id: "other", email: "x@x.com" })).toEqual({
      ok: false,
      status: 403,
      code: "NOT_INVITEE",
    });

    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValueOnce(
      pendingRow({ status: "DECLINED" }),
    );
    expect(await acceptOwnerTransfer("tr1", actor)).toEqual({
      ok: false,
      status: 400,
      code: "ALREADY_RESPONDED",
    });

    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValueOnce(
      pendingRow({ ownerId: "someone-else" }),
    );
    expect(await acceptOwnerTransfer("tr1", actor)).toEqual({
      ok: false,
      status: 409,
      code: "OWNER_CHANGED",
    });
    expect(prismaMock.course.update).not.toHaveBeenCalled();
  });

  it("returns RECIPIENT_UNAVAILABLE when the invitee is no longer a teacher", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue(pendingRow());
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t2",
      role: "student",
      banned: false,
      tier: null,
      tierExpiresAt: null,
      themePreset: null,
    });

    expect(await acceptOwnerTransfer("tr1", actor)).toEqual({
      ok: false,
      status: 409,
      code: "RECIPIENT_UNAVAILABLE",
    });
    expect(prismaMock.course.update).not.toHaveBeenCalled();
  });

  it("returns TRANSFER_BLOCKED without mutating ownership when blockers appear at accept time", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue(pendingRow());
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t2",
      role: "teacher",
      banned: false,
      tier: "free",
      tierExpiresAt: null,
      themePreset: null,
    });
    stubCollectFactsBasics({ certEnabled: true, enrollmentCount: 3 });
    mockedHasFeature.mockImplementation(async (_tier, key) => key !== FEATURES.COURSE_CERTIFICATE);

    const result = await acceptOwnerTransfer("tr1", actor);
    expect(result).toMatchObject({
      ok: false,
      status: 409,
      code: "TRANSFER_BLOCKED",
    });
    if (result.ok) throw new Error("expected failure");
    expect(result.blockers?.map((b) => b.code)).toContain("CERT_ENABLED_WITH_STUDENTS");
    expect(prismaMock.course.update).not.toHaveBeenCalled();
    expect(prismaMock.mediaAsset.updateMany).not.toHaveBeenCalled();
  });

  it("hands over ownership, moves media, clears share when leaving, audits inside the txn", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue(
      pendingRow({ keepAsCoTeacher: false }),
    );
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t2",
      role: "teacher",
      banned: false,
      tier: "premium",
      tierExpiresAt: null,
      themePreset: null,
    });
    stubCollectFactsBasics({ shareToken: "tok", keepAsCoTeacher: false });
    prismaMock.course.update.mockResolvedValue({});
    prismaMock.mediaAsset.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.courseTeacher.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.courseOwnerTransfer.update.mockResolvedValue({});
    prismaMock.adminAuditLog.create.mockResolvedValue({});

    const result = await acceptOwnerTransfer("tr1", actor);

    expect(result).toMatchObject({
      ok: true,
      courseId: "c1",
      fromUserId: "u-owner",
      toUserId: "t2",
      keepAsCoTeacher: false,
    });
    expect(prismaMock.course.update).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { ownerId: "t2", seriesId: null, shareToken: null },
    });
    // Chỉ asset đang sống mới đổi chủ — rác của chủ cũ ở lại với chủ cũ.
    expect(prismaMock.mediaAsset.updateMany).toHaveBeenCalledWith({
      where: { courseId: "c1", deletedAt: null },
      data: { ownerId: "t2" },
    });
    expect(prismaMock.courseTeacher.upsert).not.toHaveBeenCalled();
    expect(prismaMock.adminAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "course.transfer.accept",
          targetId: "c1",
        }),
      }),
    );
  });

  // ── Thùng rác + tệp đính kèm khi chuyển chủ (spec 2026-08-08 §8.1) ─────────
  it("đổi chủ cả TỆP ĐÍNH KÈM của khoá học — quota luôn thuộc chủ khoá học", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue(pendingRow());
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t2",
      role: "teacher",
      banned: false,
      tier: "premium",
      tierExpiresAt: null,
      themePreset: null,
    });
    stubCollectFactsBasics();
    stubAcceptSuccessMocks();
    prismaMock.courseTeacher.upsert.mockResolvedValue({});

    const result = await acceptOwnerTransfer("tr1", actor);

    expect(result.ok).toBe(true);
    expect(prismaMock.lessonAttachment.updateMany).toHaveBeenCalledWith({
      where: { courseId: "c1" },
      data: { ownerId: "t2" },
    });
  });

  it("KHÔI PHỤC tệp đang ở thùng rác mà khoá học vẫn dùng, rồi mới đổi chủ", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue(pendingRow());
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t2",
      role: "teacher",
      banned: false,
      tier: "premium",
      tierExpiresAt: null,
      themePreset: null,
    });
    stubCollectFactsBasics();
    stubAcceptSuccessMocks();
    prismaMock.courseTeacher.upsert.mockResolvedValue({});
    prismaMock.lesson.findMany.mockResolvedValue([
      { bunnyVideoId: "bv1", audioUrl: null },
      { bunnyVideoId: null, audioUrl: "https://r2/a.mp3" },
      { bunnyVideoId: null, audioUrl: null },
    ]);

    const result = await acceptOwnerTransfer("tr1", actor);

    expect(result.ok).toBe(true);
    // Ý định xoá của chủ cũ không được phép purge mất nội dung của khoá học giờ
    // đã thuộc người khác.
    expect(prismaMock.mediaAsset.updateMany).toHaveBeenCalledWith({
      where: {
        courseId: "c1",
        deletedAt: { not: null },
        OR: [{ bunnyVideoId: { in: ["bv1"] } }, { url: { in: ["https://r2/a.mp3"] } }],
      },
      data: { deletedAt: null, deletedById: null, purgeWarnedAt: null },
    });
    // …và khôi phục phải đi TRƯỚC lệnh đổi chủ, nếu không nó vẫn bị lọc ra.
    const calls = prismaMock.mediaAsset.updateMany.mock.calls.map(
      (c: [{ data?: Record<string, unknown> }]) => c[0]?.data,
    );
    expect(calls[0]).toMatchObject({ deletedAt: null });
    expect(calls[1]).toEqual({ ownerId: "t2" });
  });

  it("khoá học không dùng video/âm thanh nào ⇒ KHÔNG khôi phục gì cả", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue(pendingRow());
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t2",
      role: "teacher",
      banned: false,
      tier: "premium",
      tierExpiresAt: null,
      themePreset: null,
    });
    stubCollectFactsBasics();
    stubAcceptSuccessMocks();
    prismaMock.courseTeacher.upsert.mockResolvedValue({});
    prismaMock.lesson.findMany.mockResolvedValue([{ bunnyVideoId: null, audioUrl: null }]);

    await acceptOwnerTransfer("tr1", actor);

    // Một lệnh duy nhất: đổi chủ. Không có lệnh khôi phục vô nghĩa
    // (`{ in: [] }` sẽ không khớp gì nhưng vẫn là một lượt ghi thừa).
    expect(prismaMock.mediaAsset.updateMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.mediaAsset.updateMany).toHaveBeenCalledWith({
      where: { courseId: "c1", deletedAt: null },
      data: { ownerId: "t2" },
    });
  });

  it("keeps the old owner as a co-teacher without a quota check when keepAsCoTeacher", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue(
      pendingRow({ keepAsCoTeacher: true }),
    );
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t2",
      role: "teacher",
      banned: false,
      tier: "premium",
      tierExpiresAt: null,
      themePreset: null,
    });
    stubCollectFactsBasics();
    prismaMock.course.update.mockResolvedValue({});
    prismaMock.mediaAsset.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.courseTeacher.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.courseTeacher.upsert.mockResolvedValue({});
    prismaMock.courseOwnerTransfer.update.mockResolvedValue({});
    prismaMock.adminAuditLog.create.mockResolvedValue({});

    await acceptOwnerTransfer("tr1", actor);

    expect(prismaMock.course.update).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { ownerId: "t2", seriesId: null },
    });
    expect(prismaMock.courseTeacher.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { courseId_userId: { courseId: "c1", userId: "u-owner" } },
        create: expect.objectContaining({
          status: "ACCEPTED",
          invitedById: "t2",
        }),
      }),
    );
  });

  it("copies appearance settings from the old owner to the new owner", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue(pendingRow());
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t2",
      role: "teacher",
      banned: false,
      tier: "premium",
      tierExpiresAt: null,
      themePreset: null,
    });
    stubCollectFactsBasics({ ownerSettings: ownerAppearanceRow });
    stubAcceptSuccessMocks();

    await acceptOwnerTransfer("tr1", actor);

    const look = courseDefaultsFromOwner(normalizeCourseSettings(ownerAppearanceRow));
    const appearance = {
      bgType: look.bgType,
      bgColor: look.bgColor,
      bgImage: look.bgImage,
      fontScale: look.fontScale,
      contentWidth: look.contentWidth,
    };
    expect(prismaMock.courseSetting.upsert).toHaveBeenCalledWith({
      where: { userId_courseId: { userId: "t2", courseId: "c1" } },
      create: { userId: "t2", courseId: "c1", ...appearance },
      update: appearance,
    });
    expect(prismaMock.courseSetting.upsert.mock.calls[0][0].create).not.toHaveProperty("focusMode");
  });

  it("clears cert issuer and disables when recipient lacks course_certificate", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue(pendingRow());
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t2",
      role: "teacher",
      banned: false,
      tier: "free",
      tierExpiresAt: null,
      themePreset: null,
    });
    stubCollectFactsBasics({ certEnabled: true, enrollmentCount: 0 });
    mockedHasFeature.mockImplementation(async (_tier, key) => key !== FEATURES.COURSE_CERTIFICATE);
    stubAcceptSuccessMocks();

    await acceptOwnerTransfer("tr1", actor);

    expect(prismaMock.courseCertConfig.updateMany).toHaveBeenCalledWith({
      where: { courseId: "c1" },
      data: {
        issuerName: null,
        issuerTitle: null,
        signatureKey: null,
        logoKey: null,
        enabled: false,
      },
    });
  });

  it("clears cert issuer but keeps enabled when recipient has course_certificate", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue(pendingRow());
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t2",
      role: "teacher",
      banned: false,
      tier: "premium",
      tierExpiresAt: null,
      themePreset: null,
    });
    stubCollectFactsBasics({ certEnabled: true, enrollmentCount: 0 });
    mockedHasFeature.mockResolvedValue(true);
    stubAcceptSuccessMocks();

    await acceptOwnerTransfer("tr1", actor);

    expect(prismaMock.courseCertConfig.updateMany).toHaveBeenCalledWith({
      where: { courseId: "c1" },
      data: {
        issuerName: null,
        issuerTitle: null,
        signatureKey: null,
        logoKey: null,
      },
    });
    expect(prismaMock.courseCertConfig.updateMany.mock.calls[0][0].data).not.toHaveProperty(
      "enabled",
    );
  });

  it("deletes the recipient's CourseTeacher row before promoting them", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue(pendingRow());
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t2",
      role: "teacher",
      banned: false,
      tier: "premium",
      tierExpiresAt: null,
      themePreset: null,
    });
    stubCollectFactsBasics();
    stubAcceptSuccessMocks();

    await acceptOwnerTransfer("tr1", actor);

    expect(prismaMock.courseTeacher.deleteMany).toHaveBeenCalledWith({
      where: { courseId: "c1", userId: "t2" },
    });
  });

  it("marks the transfer ACCEPTED with respondedAt", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue(pendingRow());
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t2",
      role: "teacher",
      banned: false,
      tier: "premium",
      tierExpiresAt: null,
      themePreset: null,
    });
    stubCollectFactsBasics();
    stubAcceptSuccessMocks();

    await acceptOwnerTransfer("tr1", actor);

    expect(prismaMock.courseOwnerTransfer.update).toHaveBeenCalledWith({
      where: { id: "tr1" },
      data: { status: "ACCEPTED", respondedAt: expect.any(Date) },
    });
  });
});

describe("collectFacts — hasModuleLock gộp cả nhóm và bài (D-410, BR-13)", () => {
  const recipient = { id: "t2", tier: "free", tierExpiresAt: null, themePreset: null };
  const lockOr = [
    { passwordHash: { not: null } },
    { availableFrom: { not: null } },
    { availableUntil: { not: null } },
  ];

  it("không tầng nào khoá ⇒ false", async () => {
    stubCollectFactsBasics();
    const facts = await collectFacts(prismaMock as never, "c1", recipient, true);
    expect(facts?.course.hasModuleLock).toBe(false);
  });

  it.each([
    ["chương", "module"],
    ["nhóm", "section"],
    ["bài", "lesson"],
  ] as const)(
    "CHỈ %s bị khoá ⇒ true (người nhận thiếu gói vẫn được cảnh báo)",
    async (_n, model) => {
      stubCollectFactsBasics();
      prismaMock[model].count.mockResolvedValue(1);
      const facts = await collectFacts(prismaMock as never, "c1", recipient, true);
      expect(facts?.course.hasModuleLock).toBe(true);
    },
  );

  it("CHỈ lớp đặt lịch hoặc mật khẩu riêng ⇒ true", async () => {
    stubCollectFactsBasics();
    prismaMock.classScheduleOverride.count.mockResolvedValue(2);
    const facts = await collectFacts(prismaMock as never, "c1", recipient, true);
    expect(facts?.course.hasModuleLock).toBe(true);
  });

  it("đếm trong phạm vi khoá học đang chuyển, không phải toàn hệ thống", async () => {
    stubCollectFactsBasics();
    await collectFacts(prismaMock as never, "c1", recipient, true);
    expect(prismaMock.section.count).toHaveBeenCalledWith({
      where: { module: { courseId: "c1" }, OR: lockOr },
    });
    expect(prismaMock.lesson.count).toHaveBeenCalledWith({
      where: { module: { courseId: "c1" }, OR: lockOr },
    });
  });
});
