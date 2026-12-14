import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("./prisma", () => ({ prisma: prismaMock }));

// Keep the real AuthError (so `instanceof`/status checks hold); stub requireAuth.
const requireAuth = vi.fn();
vi.mock("./auth", async (importActual) => ({
  ...(await importActual<typeof import("./auth")>()),
  requireAuth: (...args: unknown[]) => requireAuth(...args),
}));

const requireFeature = vi.fn();
vi.mock("./entitlements", () => ({
  requireFeature: (...args: unknown[]) => requireFeature(...args),
}));

import { assertCertKeysForCourse, requireCertOwner } from "./cert-config";
import { AuthError } from "./auth";
import { DomainError } from "@/lib/domain-error";

const req = {} as never;

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  requireFeature.mockResolvedValue(undefined);
});

describe("requireCertOwner", () => {
  it("returns the owner context when the caller owns the course and is entitled", async () => {
    requireAuth.mockResolvedValue({ id: "u1", role: "teacher" });
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "u1" } as never);

    const result = await requireCertOwner(req, "c1");
    expect(result).toEqual({ user: { id: "u1", role: "teacher" }, ownerId: "u1" });
    expect(requireFeature).toHaveBeenCalledTimes(1);
  });

  it("allows an admin who is not the owner (ownership bypass)", async () => {
    requireAuth.mockResolvedValue({ id: "admin1", role: "admin" });
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "someoneElse" } as never);

    const result = await requireCertOwner(req, "c1");
    expect(result.ownerId).toBe("someoneElse");
  });

  it("throws 403 when the course does not exist", async () => {
    requireAuth.mockResolvedValue({ id: "u1", role: "teacher" });
    prismaMock.course.findUnique.mockResolvedValue(null);

    await expect(requireCertOwner(req, "missing")).rejects.toMatchObject({
      status: 403,
    });
    expect(requireFeature).not.toHaveBeenCalled();
  });

  it("throws 403 when a non-owner, non-admin caller attempts access", async () => {
    requireAuth.mockResolvedValue({ id: "u2", role: "teacher" });
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "owner1" } as never);

    await expect(requireCertOwner(req, "c1")).rejects.toBeInstanceOf(AuthError);
    expect(requireFeature).not.toHaveBeenCalled();
  });

  it("propagates the feature gate rejection", async () => {
    requireAuth.mockResolvedValue({ id: "u1", role: "teacher" });
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "u1" } as never);
    requireFeature.mockRejectedValue(new AuthError(403, "plan lacks certificate"));

    await expect(requireCertOwner(req, "c1")).rejects.toMatchObject({ status: 403 });
  });
});

function captureError(fn: () => void): unknown {
  try {
    fn();
  } catch (err) {
    return err;
  }
  throw new Error("expected function to throw");
}

describe("assertCertKeysForCourse", () => {
  it("accepts own-course keys", () => {
    expect(() =>
      assertCertKeysForCourse("c1", {
        logoKey: "certs/branding/c1/logo-1.png",
        signatureKey: "certs/branding/c1/signature-1.png",
        uploadKey: "certs/templates/c1/template-1.pdf",
      }),
    ).not.toThrow();
  });

  it("accepts null and undefined keys", () => {
    expect(() =>
      assertCertKeysForCourse("c1", { logoKey: null, signatureKey: null, uploadKey: null }),
    ).not.toThrow();
    expect(() => assertCertKeysForCourse("c1", {})).not.toThrow();
  });

  it("rejects a foreign logoKey", () => {
    const err = captureError(() =>
      assertCertKeysForCourse("c1", { logoKey: "certs/branding/c2/logo-1.png" }),
    );
    expect(err).toBeInstanceOf(DomainError);
    expect(err).toMatchObject({
      message: "CERT_ASSET_KEY_INVALID",
      status: 400,
      field: "logoKey",
    });
  });

  it("rejects a foreign signatureKey", () => {
    const err = captureError(() =>
      assertCertKeysForCourse("c1", { signatureKey: "certs/branding/c2/signature-1.png" }),
    );
    expect(err).toBeInstanceOf(DomainError);
    expect(err).toMatchObject({
      message: "CERT_ASSET_KEY_INVALID",
      status: 400,
      field: "signatureKey",
    });
  });

  it("rejects a foreign uploadKey", () => {
    const err = captureError(() =>
      assertCertKeysForCourse("c1", { uploadKey: "certs/templates/c2/template-1.pdf" }),
    );
    expect(err).toBeInstanceOf(DomainError);
    expect(err).toMatchObject({
      message: "CERT_ASSET_KEY_INVALID",
      status: 400,
      field: "uploadKey",
    });
  });

  it("rejects a branding key in uploadKey", () => {
    const err = captureError(() =>
      assertCertKeysForCourse("c1", { uploadKey: "certs/branding/c1/logo-1.png" }),
    );
    expect(err).toBeInstanceOf(DomainError);
    expect(err).toMatchObject({
      message: "CERT_ASSET_KEY_INVALID",
      status: 400,
      field: "uploadKey",
    });
  });
});
