import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

/**
 * Tests cho lịch sử nộp bài (spec 2026-11-24 §6.3): bảo toàn nội dung hiện tại,
 * ghi nhận một bản mới mỗi lần nộp, và nhân bản điểm lên bản mới nhất.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

vi.mock("@/utils/submission-content", () => ({
  copySubmissionObject: vi.fn(),
  submissionContentKey: (courseId: string, assignmentId: string, userId: string) =>
    `courses/${courseId}/submissions/${assignmentId}/${userId}.json`,
  submissionVersionKey: (
    courseId: string,
    assignmentId: string,
    userId: string,
    versionId: string,
  ) => `courses/${courseId}/submissions/${assignmentId}/${userId}/versions/${versionId}.json`,
}));

import {
  mirrorGradeToLatestVersion,
  preserveCurrentVersion,
  recordSubmissionVersion,
} from "./submission-versions";
import { copySubmissionObject } from "@/utils/submission-content";

const mockedCopy = vi.mocked(copySubmissionObject);

const args = { courseId: "c1", assignmentId: "a1", userId: "u1" };
const legacyKey = "courses/c1/submissions/a1/u1.json";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("preserveCurrentVersion", () => {
  it("không có Submission ⇒ không bảo toàn gì", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(null);
    await preserveCurrentVersion(args);
    expect(mockedCopy).not.toHaveBeenCalled();
    expect(prismaMock.submissionVersion.create).not.toHaveBeenCalled();
  });

  it("bản mới nhất đã ở khoá bất biến ⇒ không chép lại", async () => {
    prismaMock.submission.findUnique.mockResolvedValue({
      id: "s1",
      versions: [
        {
          id: "v2",
          versionNo: 2,
          contentKey: "courses/c1/submissions/a1/u1/versions/v2.json",
        },
      ],
    } as never);
    await preserveCurrentVersion(args);
    expect(mockedCopy).not.toHaveBeenCalled();
    expect(prismaMock.submissionVersion.update).not.toHaveBeenCalled();
  });

  it("bản mới nhất còn trỏ khoá legacy ⇒ chép sang khoá bất biến", async () => {
    prismaMock.submission.findUnique.mockResolvedValue({
      id: "s1",
      versions: [{ id: "v1", versionNo: 1, contentKey: legacyKey }],
    } as never);
    mockedCopy.mockResolvedValue(true);

    await preserveCurrentVersion(args);

    const [, toKey] = mockedCopy.mock.calls[0];
    expect(toKey).toMatch(/^courses\/c1\/submissions\/a1\/u1\/versions\/[0-9a-f-]+\.json$/);
    expect(prismaMock.submissionVersion.update).toHaveBeenCalledWith({
      where: { id: "v1" },
      data: expect.objectContaining({ contentKey: toKey }),
    });
  });

  it("bản back-fill còn trỏ khoá legacy ⇒ đồng bộ cả thời gian/tệp/điểm", async () => {
    // Code CŨ ghi đè Submission trong khoảng migrate → deploy: bản 1 (do back-fill tạo)
    // vẫn mang giá trị cũ, nên khi khoá lại phải chép cả các trường đó.
    const submittedAt = new Date("2026-11-25T10:00:00.000Z");
    const gradedAt = new Date("2026-11-26T09:00:00.000Z");
    const attachments = [
      {
        key: "courses/c1/submissions/a1/u1/files/2-b.pdf",
        name: "b.pdf",
        size: 2,
        mime: "application/pdf",
      },
    ];
    const rubricScores = { t1: 4, t2: 5 };
    prismaMock.submission.findUnique.mockResolvedValue({
      id: "s1",
      submittedAt,
      attachments,
      grade: 9,
      rubricScores,
      feedback: "Làm lại tốt hơn",
      gradedAt,
      gradedById: "t2",
      versions: [{ id: "v1", versionNo: 1, contentKey: legacyKey }],
    } as never);
    mockedCopy.mockResolvedValue(true);

    await preserveCurrentVersion(args);

    const [, toKey] = mockedCopy.mock.calls[0];
    expect(prismaMock.submissionVersion.update).toHaveBeenCalledWith({
      where: { id: "v1" },
      data: {
        contentKey: toKey,
        submittedAt,
        attachments,
        grade: 9,
        rubricScores,
        feedback: "Làm lại tốt hơn",
        gradedAt,
        gradedById: "t2",
      },
    });
  });

  it("chép thất bại (nguồn thiếu) ⇒ contentKey null", async () => {
    prismaMock.submission.findUnique.mockResolvedValue({
      id: "s1",
      versions: [{ id: "v1", versionNo: 1, contentKey: legacyKey }],
    } as never);
    mockedCopy.mockResolvedValue(false);

    await preserveCurrentVersion(args);

    expect(prismaMock.submissionVersion.update).toHaveBeenCalledWith({
      where: { id: "v1" },
      data: expect.objectContaining({ contentKey: null }),
    });
  });

  it("có Submission nhưng 0 version ⇒ tạo bản 1 từ dòng hiện tại", async () => {
    const submittedAt = new Date("2026-01-01T00:00:00.000Z");
    prismaMock.submission.findUnique.mockResolvedValue({
      id: "s1",
      submittedAt,
      attachments: null,
      grade: 7,
      rubricScores: { a: 1 },
      feedback: "ok",
      gradedAt: null,
      gradedById: "t1",
      versions: [],
    } as never);
    mockedCopy.mockResolvedValue(true);

    await preserveCurrentVersion(args);

    expect(prismaMock.submissionVersion.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        submissionId: "s1",
        versionNo: 1,
        submittedAt,
        grade: 7,
        feedback: "ok",
        gradedById: "t1",
      }),
    });
  });

  it("có Submission nhưng 0 version và khoá cũ không tồn tại ⇒ bản 1 contentKey null", async () => {
    const submittedAt = new Date("2026-01-01T00:00:00.000Z");
    prismaMock.submission.findUnique.mockResolvedValue({
      id: "s1",
      submittedAt,
      attachments: null,
      grade: 7,
      rubricScores: { a: 1 },
      feedback: "ok",
      gradedAt: null,
      gradedById: "t1",
      versions: [],
    } as never);
    mockedCopy.mockResolvedValue(false);

    await preserveCurrentVersion(args);

    expect(prismaMock.submissionVersion.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        submissionId: "s1",
        versionNo: 1,
        contentKey: null,
      }),
    });
  });
});

describe("recordSubmissionVersion", () => {
  const tx = prismaMock as unknown as Parameters<typeof recordSubmissionVersion>[0];
  const base = {
    submissionId: "s1",
    submittedAt: new Date("2026-01-01T00:00:00.000Z"),
    contentKey: "k1",
    attachments: Prisma.JsonNull,
    revisionReason: null,
  };

  it("đánh số 1 khi chưa có bản nào", async () => {
    prismaMock.submissionVersion.aggregate.mockResolvedValue({
      _max: { versionNo: null },
    } as never);
    prismaMock.submissionVersion.create.mockResolvedValue({} as never);

    const res = await recordSubmissionVersion(tx, base);

    expect(res.versionNo).toBe(1);
    expect(prismaMock.submissionVersion.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ submissionId: "s1", versionNo: 1 }),
    });
  });

  it("đánh số max + 1 (đang 2 ⇒ 3)", async () => {
    prismaMock.submissionVersion.aggregate.mockResolvedValue({
      _max: { versionNo: 2 },
    } as never);
    prismaMock.submissionVersion.create.mockResolvedValue({} as never);

    const res = await recordSubmissionVersion(tx, base);

    expect(res.versionNo).toBe(3);
  });
});

describe("mirrorGradeToLatestVersion", () => {
  const tx = prismaMock as unknown as Parameters<typeof mirrorGradeToLatestVersion>[0];
  const snapshot = {
    grade: 80,
    rubricScores: Prisma.JsonNull,
    feedback: "Tốt",
    gradedAt: new Date("2026-01-02T00:00:00.000Z"),
    gradedById: "t1",
  };

  it("chỉ ghi lên bản có versionNo lớn nhất", async () => {
    prismaMock.submissionVersion.findFirst.mockResolvedValue({ id: "v9" } as never);
    prismaMock.submissionVersion.update.mockResolvedValue({} as never);

    await mirrorGradeToLatestVersion(tx, "s1", snapshot);

    expect(prismaMock.submissionVersion.findFirst).toHaveBeenCalledWith({
      where: { submissionId: "s1" },
      orderBy: { versionNo: "desc" },
      select: { id: true },
    });
    expect(prismaMock.submissionVersion.update).toHaveBeenCalledWith({
      where: { id: "v9" },
      data: expect.objectContaining({ grade: 80, feedback: "Tốt", gradedById: "t1" }),
    });
  });

  it("không có bản nào ⇒ không làm gì", async () => {
    prismaMock.submissionVersion.findFirst.mockResolvedValue(null);
    await mirrorGradeToLatestVersion(tx, "s1", snapshot);
    expect(prismaMock.submissionVersion.update).not.toHaveBeenCalled();
  });
});
