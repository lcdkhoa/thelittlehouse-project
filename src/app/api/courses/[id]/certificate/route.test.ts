import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for GET|PUT /api/courses/[id]/certificate — read + upsert the course's
 * certificate config. Auth is the `requireCertOwner` chokepoint (mocked); the
 * `@/lib/auth` mock supplies a real AuthError so handleApiError maps deny → 403.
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
  return { AuthError };
});

vi.mock("@/lib/cert-config", () => ({ requireCertOwner: vi.fn() }));
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

import { GET, PUT } from "./route";
import { AuthError } from "@/lib/auth";
import { requireCertOwner } from "@/lib/cert-config";
import { recordCourseEdit } from "@/lib/course-edit-log";

const mockedRequireOwner = vi.mocked(requireCertOwner);
const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

const validConfig = {
  enabled: true,
  language: "vi",
  mode: "builtin",
  templateId: "classic",
  accentColor: "#123456",
  logoKey: null,
  signatureKey: null,
  issuerName: null,
  issuerTitle: null,
  uploadKey: null,
  uploadType: null,
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireOwner.mockResolvedValue({ user: { id: "u-owner" } } as never);
});

describe("GET /api/courses/[id]/certificate", () => {
  it("returns the stored config", async () => {
    prismaMock.courseCertConfig.findUnique.mockResolvedValue({ courseId: "c1", enabled: true });
    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.enabled).toBe(true);
  });

  it("maps a deny (403) from requireCertOwner", async () => {
    mockedRequireOwner.mockRejectedValue(new AuthError(403, "Ultra required"));
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
  });
});

describe("PUT /api/courses/[id]/certificate", () => {
  it("upserts the config", async () => {
    prismaMock.courseCertConfig.upsert.mockResolvedValue({ courseId: "c1", ...validConfig });
    const res = await PUT(makeReq(validConfig), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(prismaMock.courseCertConfig.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { courseId: "c1" } }),
    );
    expect(body.data.courseId).toBe("c1");
  });

  it("returns 400 on an invalid config (zod)", async () => {
    const res = await PUT(makeReq({ ...validConfig, language: "fr" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.courseCertConfig.upsert).not.toHaveBeenCalled();
  });

  it("records UPDATE certificate edit log", async () => {
    prismaMock.courseCertConfig.upsert.mockResolvedValue({ courseId: "c1", ...validConfig });
    prismaMock.course.findUnique.mockResolvedValue({ title: "Khóa Cert" } as never);

    const res = await PUT(makeReq(validConfig), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-owner", impersonatedBy: undefined },
      targetType: "COURSE",
      targetId: "c1",
      targetLabel: expect.any(Function),
      action: "UPDATE",
      fields: ["certificate"],
    });
    const labelFn = mockedRecordCourseEdit.mock.calls[0][0].targetLabel as () => Promise<unknown>;
    await expect(labelFn()).resolves.toBe("Khóa Cert");
  });
});
