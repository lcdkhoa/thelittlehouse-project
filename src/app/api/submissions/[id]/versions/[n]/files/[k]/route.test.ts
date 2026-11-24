import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../../../test/prisma-mock";

/**
 * Tests for GET /api/submissions/[id]/versions/[n]/files/[k] — 302 tới URL R2
 * ký NGẮN HẠN cho MỘT tệp của MỘT bản nộp (link trong Excel export).
 * spec 2026-11-24 §7.3
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError, requireAuth: vi.fn(), isCourseTeacher: vi.fn() };
});

vi.mock("@/lib/course-access", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/course-access")>();
  return { ...actual, getCourseOwner: vi.fn() };
});

vi.mock("@/lib/entitlements", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/entitlements")>();
  return { ...actual, requireFeatureForTier: vi.fn() };
});

vi.mock("@/utils/submission-content", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/utils/submission-content")>();
  return { ...actual, getSubmissionFileUrl: vi.fn() };
});

import { GET } from "./route";
import { AuthError, isCourseTeacher, requireAuth } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";
import { requireFeatureForTier } from "@/lib/entitlements";
import { getSubmissionFileUrl } from "@/utils/submission-content";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedIsCourseTeacher = vi.mocked(isCourseTeacher);
const mockedOwner = vi.mocked(getCourseOwner);
const mockedRequireFeature = vi.mocked(requireFeatureForTier);
const mockedFileUrl = vi.mocked(getSubmissionFileUrl);

const FILE = {
  key: "courses/c1/submissions/a1/u-student/files/1-a.pdf",
  name: "a.pdf",
  size: 1,
  mime: "application/pdf",
};

function makeReq(name?: string): NextRequest {
  const base = "https://nho.test/api/submissions/sub1/versions/1/files/0";
  const url = new URL(name === undefined ? base : `${base}?name=${encodeURIComponent(name)}`);
  return { headers: new Headers(), nextUrl: url } as unknown as NextRequest;
}

function ctx(n = "1", k = "0") {
  return { params: Promise.resolve({ id: "sub1", n, k }) };
}

function submission(overrides: Record<string, unknown> = {}) {
  return {
    id: "sub1",
    userId: "u-student",
    attachments: [],
    assignment: { id: "a1", lesson: { module: { courseId: "c1" } } },
    ...overrides,
  };
}

function version(attachments: unknown[] = [FILE], versionNo = 1) {
  return { submissionId: "sub1", versionNo, attachments };
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
  mockedIsCourseTeacher.mockResolvedValue(true as never);
  mockedOwner.mockResolvedValue({ ownerTier: "ULTRA" } as never);
  mockedRequireFeature.mockResolvedValue(undefined as never);
  mockedFileUrl.mockResolvedValue("https://r2/signed");
  prismaMock.submission.findUnique.mockResolvedValue(submission());
  prismaMock.submissionVersion.findUnique.mockResolvedValue(version());
  prismaMock.submissionVersion.count.mockResolvedValue(0);
});

describe("GET /api/submissions/[id]/versions/[n]/files/[k]", () => {
  it("chủ khoá ⇒ 302 tới URL ký 300 giây", async () => {
    const res = await GET(makeReq(), ctx());
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("https://r2/signed");
    expect(mockedFileUrl).toHaveBeenCalledWith(FILE.key, FILE.name, 300);
  });

  it("?name=… is passed (sanitized) to getSubmissionFileUrl", async () => {
    const res = await GET(makeReq("HS01_B1_1.1_ban1.docx"), ctx());
    expect(res.status).toBe(302);
    expect(mockedFileUrl).toHaveBeenCalledWith(FILE.key, "HS01_B1_1.1_ban1.docx", 300);
  });

  it("no name ⇒ original name", async () => {
    await GET(makeReq(), ctx());
    expect(mockedFileUrl).toHaveBeenCalledWith(FILE.key, FILE.name, 300);
  });

  it('name with "../x" or "a/b" is sanitized', async () => {
    await GET(makeReq("../x/a/b.docx"), ctx());
    expect(mockedFileUrl).toHaveBeenCalledWith(FILE.key, "..xab.docx", 300);
  });

  it("bỏ ký tự điều khiển và ký tự cấm trong ?name=", async () => {
    await GET(makeReq('a"b\r\nc\\d.pdf'), ctx());
    expect(mockedFileUrl).toHaveBeenCalledWith(FILE.key, "abcd.pdf", 300);
  });

  it("?name= dài 200 ký tự ⇒ cắt còn 150", async () => {
    await GET(makeReq("a".repeat(200)), ctx());
    const [, name] = mockedFileUrl.mock.calls[0];
    expect(name).toHaveLength(150);
  });

  it("?name= chỉ có ký tự điều khiển ⇒ dùng tên gốc đã làm sạch", async () => {
    prismaMock.submissionVersion.findUnique.mockResolvedValue(
      version([{ ...FILE, name: 'x"y.pdf' }]),
    );
    await GET(makeReq("\u0001"), ctx());
    expect(mockedFileUrl).toHaveBeenCalledWith(FILE.key, "xy.pdf", 300);
  });

  it("bỏ U+202E (RLO) khỏi ?name=", async () => {
    await GET(makeReq("a\u202eb.pdf"), ctx());
    expect(mockedFileUrl).toHaveBeenCalledWith(FILE.key, "ab.pdf", 300);
  });

  it("không có ?name= ⇒ làm sạch cả attachment.name", async () => {
    prismaMock.submissionVersion.findUnique.mockResolvedValue(
      version([{ ...FILE, name: 'x"y.pdf' }]),
    );
    await GET(makeReq(), ctx());
    expect(mockedFileUrl).toHaveBeenCalledWith(FILE.key, "xy.pdf", 300);
  });

  it("co-teacher ⇒ 302", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-co", role: "teacher" } as never);
    const res = await GET(makeReq(), ctx());
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("https://r2/signed");
  });

  it("admin ⇒ 302 và không kiểm tier", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-admin", role: "admin" } as never);
    const res = await GET(makeReq(), ctx());
    expect(res.status).toBe(302);
    expect(mockedIsCourseTeacher).not.toHaveBeenCalled();
    expect(mockedOwner).not.toHaveBeenCalled();
    expect(mockedRequireFeature).not.toHaveBeenCalled();
  });

  it("học sinh nộp bài ⇒ 403", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-student", role: "student" } as never);
    mockedIsCourseTeacher.mockResolvedValue(false as never);
    const res = await GET(makeReq(), ctx());
    expect(res.status).toBe(403);
    expect(mockedFileUrl).not.toHaveBeenCalled();
  });

  it("học sinh khác ⇒ 403", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-other", role: "student" } as never);
    mockedIsCourseTeacher.mockResolvedValue(false as never);
    const res = await GET(makeReq(), ctx());
    expect(res.status).toBe(403);
  });

  it("chưa đăng nhập ⇒ 401", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));
    const res = await GET(makeReq(), ctx());
    expect(res.status).toBe(401);
    expect(prismaMock.submission.findUnique).not.toHaveBeenCalled();
  });

  it("tier chủ khoá thiếu gradebook_export ⇒ 403 không presign", async () => {
    mockedOwner.mockResolvedValue({ ownerTier: "FREE" } as never);
    mockedRequireFeature.mockRejectedValue(new AuthError(403, "errors.featureLocked"));
    const res = await GET(makeReq(), ctx());
    expect(res.status).toBe(403);
    expect(mockedFileUrl).not.toHaveBeenCalled();
    expect(prismaMock.submissionVersion.findUnique).not.toHaveBeenCalled();
  });

  it("k ngoài danh sách ⇒ 404", async () => {
    const res = await GET(makeReq(), ctx("1", "5"));
    expect(res.status).toBe(404);
    expect(mockedFileUrl).not.toHaveBeenCalled();
  });

  it("n không tồn tại ⇒ 404", async () => {
    prismaMock.submissionVersion.findUnique.mockResolvedValue(null);
    const res = await GET(makeReq(), ctx("2", "0"));
    expect(res.status).toBe(404);
    expect(mockedFileUrl).not.toHaveBeenCalled();
  });

  it('n="abc" ⇒ 404', async () => {
    const res = await GET(makeReq(), ctx("abc", "0"));
    expect(res.status).toBe(404);
    expect(prismaMock.submissionVersion.findUnique).not.toHaveBeenCalled();
    expect(mockedFileUrl).not.toHaveBeenCalled();
  });

  it("khoá tệp không thuộc bài này ⇒ 404 không presign", async () => {
    prismaMock.submissionVersion.findUnique.mockResolvedValue(
      version([{ ...FILE, key: "courses/c1/submissions/a1/u-other/files/1-a.pdf" }]),
    );
    const res = await GET(makeReq(), ctx());
    expect(res.status).toBe(404);
    expect(mockedFileUrl).not.toHaveBeenCalled();
  });

  it("bài cũ chưa có bản, n=1 ⇒ dùng attachments của Submission", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(submission({ attachments: [FILE] }));
    prismaMock.submissionVersion.findUnique.mockResolvedValue(null);
    prismaMock.submissionVersion.count.mockResolvedValue(0);
    const res = await GET(makeReq(), ctx("1", "0"));
    expect(res.status).toBe(302);
    expect(mockedFileUrl).toHaveBeenCalledWith(FILE.key, FILE.name, 300);
  });

  it("Cache-Control no-store", async () => {
    const res = await GET(makeReq(), ctx());
    expect(res.status).toBe(302);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});
