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

vi.mock("@/lib/cert-config", () => ({
  requireCertOwner: vi.fn(),
  assertCertKeysForCourse: vi.fn(),
}));
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

import { GET, PUT } from "./route";
import { AuthError } from "@/lib/auth";
import { assertCertKeysForCourse, requireCertOwner } from "@/lib/cert-config";
import { recordCourseEdit } from "@/lib/course-edit-log";
import { DomainError } from "@/lib/domain-error";

const mockedRequireOwner = vi.mocked(requireCertOwner);
const mockedAssertCertKeys = vi.mocked(assertCertKeysForCourse);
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

function rejectForeignCertKeys(
  courseId: string,
  cfg: { logoKey?: string | null; signatureKey?: string | null; uploadKey?: string | null },
): void {
  const checks = [
    ["logoKey", "branding"],
    ["signatureKey", "branding"],
    ["uploadKey", "template"],
  ] as const;
  for (const [field, kind] of checks) {
    const key = cfg[field];
    if (key == null) continue;
    const prefix = `certs/${kind === "branding" ? "branding" : "templates"}/${courseId}/`;
    if (!key.startsWith(prefix)) {
      throw new DomainError("CERT_ASSET_KEY_INVALID", 400, field);
    }
  }
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireOwner.mockResolvedValue({ user: { id: "u-owner" } } as never);
  mockedAssertCertKeys.mockReset();
  mockedAssertCertKeys.mockImplementation(rejectForeignCertKeys);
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

  it("rejects a logoKey that belongs to another course", async () => {
    const res = await PUT(
      makeReq({ ...validConfig, logoKey: "certs/branding/c2/logo-1.png" }),
      params,
    );
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body).toMatchObject({
      success: false,
      error: "CERT_ASSET_KEY_INVALID",
      field: "logoKey",
    });
    expect(prismaMock.courseCertConfig.upsert).not.toHaveBeenCalled();
  });

  it("rejects an uploadKey outside the course's template prefix", async () => {
    const res = await PUT(makeReq({ ...validConfig, uploadKey: "certs/issued/x.pdf" }), params);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body).toMatchObject({
      success: false,
      error: "CERT_ASSET_KEY_INVALID",
      field: "uploadKey",
    });
    expect(prismaMock.courseCertConfig.upsert).not.toHaveBeenCalled();
  });

  it("accepts own-course asset keys", async () => {
    prismaMock.courseCertConfig.upsert.mockResolvedValue({ courseId: "c1", ...validConfig });
    const res = await PUT(
      makeReq({
        ...validConfig,
        logoKey: "certs/branding/c1/logo-1.png",
        signatureKey: "certs/branding/c1/signature-1.png",
        uploadKey: "certs/templates/c1/template-1.pdf",
      }),
      params,
    );
    expect(res.status).toBe(200);
    expect(prismaMock.courseCertConfig.upsert).toHaveBeenCalled();
  });

  it("accepts all-null asset keys", async () => {
    prismaMock.courseCertConfig.upsert.mockResolvedValue({ courseId: "c1", ...validConfig });
    const res = await PUT(makeReq(validConfig), params);
    expect(res.status).toBe(200);
  });

  it("rejects a key longer than 300 characters", async () => {
    const res = await PUT(makeReq({ ...validConfig, logoKey: "a".repeat(301) }), params);
    expect(res.status).toBe(400);
    expect(mockedAssertCertKeys).not.toHaveBeenCalled();
    expect(prismaMock.courseCertConfig.upsert).not.toHaveBeenCalled();
  });

  it("enforces the templateId length limit", async () => {
    const tooLong = await PUT(makeReq({ ...validConfig, templateId: "t".repeat(65) }), params);
    expect(tooLong.status).toBe(400);
    expect(prismaMock.courseCertConfig.upsert).not.toHaveBeenCalled();

    prismaMock.courseCertConfig.upsert.mockResolvedValue({ courseId: "c1", ...validConfig });
    const maxLength = await PUT(makeReq({ ...validConfig, templateId: "t".repeat(64) }), params);
    expect(maxLength.status).toBe(200);
  });
});
