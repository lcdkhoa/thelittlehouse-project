import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Real RBAC through requirePermission + resolveClassCourse (D-213 / F8).
 * Chỉ mock session, Prisma và service mã học sinh — không mock chốt chặn.
 */
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const { mockGetSession, StudentCodeConflictErrorMock } = vi.hoisted(() => {
  // Định nghĩa TRONG hoisted: route `instanceof` đúng lớp này, nên mock phải
  // re-export chính nó chứ không phải một lớp na ná.
  class StudentCodeConflictError extends Error {
    readonly conflicts: unknown[];

    constructor(conflicts: unknown[]) {
      super("errors.studentCodes.conflict");
      this.name = "StudentCodeConflictError";
      this.conflicts = conflicts;
    }
  }
  return { mockGetSession: vi.fn(), StudentCodeConflictErrorMock: StudentCodeConflictError };
});

vi.mock("@/lib/auth-server", () => ({
  auth: { api: { getSession: mockGetSession } },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));
vi.mock("@/lib/student-code-service", () => ({
  getCodeContext: vi.fn(),
  saveCodes: vi.fn(),
  StudentCodeConflictError: StudentCodeConflictErrorMock,
}));

import { getCodeContext, saveCodes, StudentCodeConflictError } from "@/lib/student-code-service";
import { GET, PUT } from "./route";

const url = "http://x/api/classes/cls1/student-codes";
const params = { params: Promise.resolve({ id: "cls1" }) };
const getReq = () => new Request(url) as never;
const putReq = (body: unknown) =>
  new Request(url, {
    method: "PUT",
    body: typeof body === "string" ? body : JSON.stringify(body),
  }) as never;

function session(overrides: Record<string, unknown> = {}) {
  return {
    user: {
      id: "actor1",
      email: "actor@x.com",
      role: "teacher",
      tier: "premium",
      tierExpiresAt: null,
      themePreset: null,
      ...overrides,
    },
  };
}

const codeContext = {
  members: [
    {
      userId: "u1",
      name: "An",
      email: "u1@x.com",
      code: "12B2-01",
      firstJoinedAt: "2026-01-01T00:00:00.000Z",
    },
  ],
  reservedCodes: ["12B2-09"],
};

// resolveClassCourse đọc `select: { courseId }`, bước kiểm kind đọc
// `select: { kind }` — cùng model nên một mock phục vụ cả hai lượt.
type ClassSelect = { select?: { courseId?: boolean; kind?: boolean } };
const classRow = (kind: "MANAGED" | "OPEN") => (args: ClassSelect) =>
  args.select?.courseId ? { courseId: "c1" } : { kind };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  prismaMock.class.findUnique.mockImplementation(classRow("MANAGED"));
  prismaMock.course.findUnique.mockResolvedValue({ ownerId: "owner1" });
  prismaMock.courseTeacher.findUnique.mockResolvedValue(null);
  vi.mocked(getCodeContext).mockResolvedValue(codeContext as never);
  vi.mocked(saveCodes).mockResolvedValue({ saved: 2 });
});

describe("GET /api/classes/[id]/student-codes — RBAC thật (không mock requirePermission)", () => {
  it("chủ khoá ⇒ 200 kèm ngữ cảnh mã", async () => {
    mockGetSession.mockResolvedValue(session({ id: "owner1" }));

    const res = await GET(getReq(), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual(codeContext);
  });

  it("trợ giảng ACCEPTED ⇒ 403, không đọc mã", async () => {
    mockGetSession.mockResolvedValue(session({ id: "co-ok" }));
    prismaMock.courseTeacher.findUnique.mockResolvedValue({ status: "ACCEPTED" });

    const res = await GET(getReq(), params);
    expect(res.status).toBe(403);
    expect(getCodeContext).not.toHaveBeenCalled();
  });

  it("ADMIN ⇒ 200", async () => {
    mockGetSession.mockResolvedValue(session({ id: "admin1", role: "admin" }));

    const res = await GET(getReq(), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual(codeContext);
  });

  it("HỌC SINH ⇒ 403, không đọc mã", async () => {
    mockGetSession.mockResolvedValue(session({ id: "stu1", role: "student" }));

    const res = await GET(getReq(), params);
    expect(res.status).toBe(403);
    expect(getCodeContext).not.toHaveBeenCalled();
  });

  it("chưa đăng nhập ⇒ 401", async () => {
    mockGetSession.mockResolvedValue(null);

    const res = await GET(getReq(), params);
    expect(res.status).toBe(401);
    expect(getCodeContext).not.toHaveBeenCalled();
  });

  it("lớp OPEN ⇒ 400 errors.studentCodes.openClass", async () => {
    mockGetSession.mockResolvedValue(session({ id: "owner1" }));
    prismaMock.class.findUnique.mockImplementation(classRow("OPEN"));

    const res = await GET(getReq(), params);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("errors.studentCodes.openClass");
    expect(getCodeContext).not.toHaveBeenCalled();
  });

  it("lớp không tồn tại ⇒ 404", async () => {
    mockGetSession.mockResolvedValue(session({ id: "owner1" }));
    prismaMock.class.findUnique.mockResolvedValue(null);

    const res = await GET(getReq(), params);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("CLASS_NOT_FOUND");
  });
});

describe("PUT /api/classes/[id]/student-codes — RBAC thật (không mock requirePermission)", () => {
  const assignments = [
    { userId: "u1", code: "12B2-01", expected: "12B2-01" },
    { userId: "u2", code: null, expected: null },
  ];

  it("chủ khoá ⇒ 200, ghi lô với actorId = owner", async () => {
    mockGetSession.mockResolvedValue(session({ id: "owner1" }));

    const res = await PUT(putReq({ assignments }), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ saved: 2 });
    expect(saveCodes).toHaveBeenCalledWith("cls1", assignments, "owner1");
  });

  it("trợ giảng ACCEPTED ⇒ 403, không ghi", async () => {
    mockGetSession.mockResolvedValue(session({ id: "co-ok" }));
    prismaMock.courseTeacher.findUnique.mockResolvedValue({ status: "ACCEPTED" });

    const res = await PUT(putReq({ assignments }), params);
    expect(res.status).toBe(403);
    expect(saveCodes).not.toHaveBeenCalled();
  });

  it("ADMIN ⇒ 200", async () => {
    mockGetSession.mockResolvedValue(session({ id: "admin1", role: "admin" }));

    const res = await PUT(putReq({ assignments }), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ saved: 2 });
  });

  it("HỌC SINH ⇒ 403, không ghi", async () => {
    mockGetSession.mockResolvedValue(session({ id: "stu1", role: "student" }));

    const res = await PUT(putReq({ assignments }), params);
    expect(res.status).toBe(403);
    expect(saveCodes).not.toHaveBeenCalled();
  });

  it("chưa đăng nhập ⇒ 401, không ghi", async () => {
    mockGetSession.mockResolvedValue(null);

    const res = await PUT(putReq({ assignments }), params);
    expect(res.status).toBe(401);
    expect(saveCodes).not.toHaveBeenCalled();
  });

  it("lớp OPEN ⇒ 400, không ghi", async () => {
    mockGetSession.mockResolvedValue(session({ id: "owner1" }));
    prismaMock.class.findUnique.mockImplementation(classRow("OPEN"));

    const res = await PUT(putReq({ assignments }), params);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("errors.studentCodes.openClass");
    expect(saveCodes).not.toHaveBeenCalled();
  });

  it("lô rỗng ⇒ 400, không ghi", async () => {
    mockGetSession.mockResolvedValue(session({ id: "owner1" }));

    const res = await PUT(putReq({ assignments: [] }), params);
    expect(res.status).toBe(400);
    expect(saveCodes).not.toHaveBeenCalled();
  });

  it("mã 41 ký tự ⇒ 400, không ghi", async () => {
    mockGetSession.mockResolvedValue(session({ id: "owner1" }));

    const res = await PUT(
      putReq({ assignments: [{ userId: "u1", code: "x".repeat(41), expected: null }] }),
      params,
    );
    expect(res.status).toBe(400);
    expect(saveCodes).not.toHaveBeenCalled();
  });

  it("thiếu expected ⇒ 400, không ghi", async () => {
    mockGetSession.mockResolvedValue(session({ id: "owner1" }));

    const res = await PUT(putReq({ assignments: [{ userId: "u1", code: "12B2-01" }] }), params);
    expect(res.status).toBe(400);
    expect(saveCodes).not.toHaveBeenCalled();
  });

  it("JSON hỏng ⇒ 400, không ghi", async () => {
    mockGetSession.mockResolvedValue(session({ id: "owner1" }));

    const res = await PUT(putReq("{not json"), params);
    expect(res.status).toBe(400);
    expect(saveCodes).not.toHaveBeenCalled();
  });

  it("lô xung đột ⇒ 409 kèm details.conflicts", async () => {
    mockGetSession.mockResolvedValue(session({ id: "owner1" }));
    const conflicts = [{ userId: "u1", reason: "taken", code: "12B2-01", takenBy: "An" }];
    vi.mocked(saveCodes).mockRejectedValue(new StudentCodeConflictError(conflicts as never));

    const res = await PUT(putReq({ assignments }), params);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe("errors.studentCodes.conflict");
    expect(body.details.conflicts).toEqual(conflicts);
  });
});
