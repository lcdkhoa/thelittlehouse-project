import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

/**
 * `checkAndIssueCert` runs after every lesson-completion write; it must never
 * throw into the caller (all failures are swallowed + logged). This covers
 * every early-return gate (idempotency, config, owner entitlement,
 * completion), the happy path (render → create → upload → patch → notify),
 * the code-collision retry loop, custom-mode asset fetching, and the
 * catch-all error swallow. Side-effect seams mocked: prisma, entitlements,
 * cert-generator (PDF rendering), cert-storage (R2), notifications, and
 * global fetch (branding asset bytes).
 */

vi.mock("./prisma", () => ({ prisma: prismaMock }));

const { mockHasFeatureForTier } = vi.hoisted(() => ({ mockHasFeatureForTier: vi.fn() }));
vi.mock("./entitlements", () => ({ hasFeatureForTier: mockHasFeatureForTier }));

vi.mock("./class-roster", () => ({
  hasManagedMembership: vi.fn(),
}));

const { mockRenderCertificate } = vi.hoisted(() => ({ mockRenderCertificate: vi.fn() }));
vi.mock("./cert-generator", () => ({ renderCertificate: mockRenderCertificate }));

const { mockGetCertAssetUrl, mockUploadCertPdf, mockIsCourseCertAssetKey } = vi.hoisted(() => ({
  mockGetCertAssetUrl: vi.fn(),
  mockUploadCertPdf: vi.fn(),
  mockIsCourseCertAssetKey: vi.fn(),
}));
vi.mock("@/utils/cert-storage", () => ({
  getCertAssetUrl: mockGetCertAssetUrl,
  uploadCertPdf: mockUploadCertPdf,
  isCourseCertAssetKey: mockIsCourseCertAssetKey,
}));

const { mockCreateTransactionalNotification } = vi.hoisted(() => ({
  mockCreateTransactionalNotification: vi.fn(),
}));
vi.mock("./notifications", () => ({
  createTransactionalNotification: mockCreateTransactionalNotification,
}));

const { mockGenerateCertCode } = vi.hoisted(() => ({ mockGenerateCertCode: vi.fn() }));
vi.mock("./cert-code", () => ({ generateCertCode: mockGenerateCertCode }));

import { hasManagedMembership } from "./class-roster";
import { checkAndIssueCert, isCourseComplete, isEligibleForCertificate } from "./cert-service";

const baseCourse = {
  title: "Intro to Algebra",
  owner: { tier: "ultra", tierExpiresAt: null, brandId: null },
};

const baseConfig = {
  enabled: true,
  mode: "builtin",
  templateId: "classic",
  accentColor: "#123456",
  logoKey: null,
  signatureKey: null,
  uploadKey: null,
  uploadType: null,
  anchors: null,
  issuerName: "Nhà Nhỏ",
  issuerTitle: "Director",
  language: "vi",
};

beforeEach(() => {
  resetPrismaMock();
  mockHasFeatureForTier.mockReset().mockResolvedValue(true);
  mockRenderCertificate.mockReset().mockResolvedValue(Buffer.from("pdf-bytes"));
  mockGetCertAssetUrl.mockReset().mockResolvedValue(null);
  mockIsCourseCertAssetKey.mockReset().mockReturnValue(true);
  mockUploadCertPdf.mockReset().mockResolvedValue("certs/issued/cert1.pdf");
  mockCreateTransactionalNotification.mockReset().mockResolvedValue(undefined);
  mockGenerateCertCode.mockReset().mockReturnValue("LH-AAAA-1111");
  vi.mocked(hasManagedMembership).mockReset().mockResolvedValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("isCourseComplete", () => {
  it("returns false when the course has no required lessons", async () => {
    prismaMock.lesson.count.mockResolvedValue(0);
    expect(await isCourseComplete("u1", "c1")).toBe(false);
    expect(prismaMock.lessonProgress.count).not.toHaveBeenCalled();
  });

  it("returns true when completed count meets the required total", async () => {
    prismaMock.lesson.count.mockResolvedValue(5);
    prismaMock.lessonProgress.count.mockResolvedValue(5);
    expect(await isCourseComplete("u1", "c1")).toBe(true);
  });

  it("returns false when completed count is under the required total", async () => {
    prismaMock.lesson.count.mockResolvedValue(5);
    prismaMock.lessonProgress.count.mockResolvedValue(4);
    expect(await isCourseComplete("u1", "c1")).toBe(false);
  });
});

function arrangeHappyPath() {
  prismaMock.certificate.findUnique.mockImplementation(
    ({ where }: { where: Record<string, unknown> }) => {
      if (where.code) return Promise.resolve(null); // no collision
      return Promise.resolve(null); // no existing cert
    },
  );
  prismaMock.courseCertConfig.findUnique.mockResolvedValue(baseConfig);
  prismaMock.course.findUnique.mockResolvedValue(baseCourse);
  prismaMock.lesson.count.mockResolvedValue(3);
  prismaMock.lessonProgress.count.mockResolvedValue(3);
  prismaMock.user.findUnique.mockResolvedValue({ name: "Nguyễn Văn A" });
  prismaMock.certificate.create.mockResolvedValue({ id: "cert1" });
  prismaMock.certificate.update.mockResolvedValue({ id: "cert1" });
}

describe("checkAndIssueCert — early-return gates", () => {
  it("does nothing when a certificate already exists (idempotent)", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue({ id: "existing" });
    await checkAndIssueCert("u1", "c1");
    expect(prismaMock.courseCertConfig.findUnique).not.toHaveBeenCalled();
    expect(mockRenderCertificate).not.toHaveBeenCalled();
  });

  it("does nothing when there is no cert config", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    prismaMock.courseCertConfig.findUnique.mockResolvedValue(null);
    await checkAndIssueCert("u1", "c1");
    expect(prismaMock.course.findUnique).not.toHaveBeenCalled();
  });

  it("does nothing when the config exists but is disabled", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    prismaMock.courseCertConfig.findUnique.mockResolvedValue({ ...baseConfig, enabled: false });
    await checkAndIssueCert("u1", "c1");
    expect(prismaMock.course.findUnique).not.toHaveBeenCalled();
  });

  it("does nothing when the course cannot be found", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    prismaMock.courseCertConfig.findUnique.mockResolvedValue(baseConfig);
    prismaMock.course.findUnique.mockResolvedValue(null);
    await checkAndIssueCert("u1", "c1");
    expect(mockHasFeatureForTier).not.toHaveBeenCalled();
  });

  it("does nothing when the owner is no longer entitled (tier downgraded)", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    prismaMock.courseCertConfig.findUnique.mockResolvedValue(baseConfig);
    prismaMock.course.findUnique.mockResolvedValue(baseCourse);
    mockHasFeatureForTier.mockResolvedValue(false);
    await checkAndIssueCert("u1", "c1");
    expect(prismaMock.lesson.count).not.toHaveBeenCalled();
    expect(mockRenderCertificate).not.toHaveBeenCalled();
  });

  it("does nothing when the learner has not completed 100% of required lessons", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    prismaMock.courseCertConfig.findUnique.mockResolvedValue(baseConfig);
    prismaMock.course.findUnique.mockResolvedValue(baseCourse);
    prismaMock.lesson.count.mockResolvedValue(5);
    prismaMock.lessonProgress.count.mockResolvedValue(2);
    await checkAndIssueCert("u1", "c1");
    expect(mockRenderCertificate).not.toHaveBeenCalled();
  });

  it("HỌC VIÊN TỰ DO hoàn thành ⇒ KHÔNG cấp chứng chỉ (Đ9/§5.9)", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    prismaMock.courseCertConfig.findUnique.mockResolvedValue(baseConfig);
    prismaMock.course.findUnique.mockResolvedValue(baseCourse);
    vi.mocked(hasManagedMembership).mockResolvedValue(false);
    await checkAndIssueCert("u1", "c1");
    expect(mockRenderCertificate).not.toHaveBeenCalled();
    expect(prismaMock.lesson.count).not.toHaveBeenCalled();
  });
});

describe("isEligibleForCertificate", () => {
  it("ủy thác hasManagedMembership (kể cả hàng leftAt — §13.8 luật 7)", async () => {
    vi.mocked(hasManagedMembership).mockResolvedValue(true);
    expect(await isEligibleForCertificate("u1", "c1")).toBe(true);
    expect(hasManagedMembership).toHaveBeenCalledWith("u1", "c1");
  });
});

describe("checkAndIssueCert — happy path", () => {
  it("renders, creates, uploads, patches the fileKey, and notifies the learner", async () => {
    arrangeHappyPath();
    await checkAndIssueCert("u1", "c1");

    expect(mockRenderCertificate).toHaveBeenCalledTimes(1);
    const [renderOpts, renderData] = mockRenderCertificate.mock.calls[0];
    expect(renderOpts.mode).toBe("builtin");
    expect(renderData.studentName).toBe("Nguyễn Văn A");
    expect(renderData.courseTitle).toBe("Intro to Algebra");
    expect(renderData.code).toBe("LH-AAAA-1111");

    expect(prismaMock.certificate.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        code: "LH-AAAA-1111",
        userId: "u1",
        courseId: "c1",
        studentName: "Nguyễn Văn A",
        courseTitle: "Intro to Algebra",
        fileKey: "",
      }),
      select: { id: true },
    });
    expect(mockUploadCertPdf).toHaveBeenCalledWith("cert1", expect.any(Buffer));
    expect(prismaMock.certificate.update).toHaveBeenCalledWith({
      where: { id: "cert1" },
      data: { fileKey: "certs/issued/cert1.pdf" },
    });
    expect(mockCreateTransactionalNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "u1", data: { courseId: "c1", code: "LH-AAAA-1111" } }),
    );
  });

  it("falls back to default studentName/courseTitle when blank", async () => {
    arrangeHappyPath();
    prismaMock.user.findUnique.mockResolvedValue({ name: "   " });
    prismaMock.course.findUnique.mockResolvedValue({ ...baseCourse, title: "" });
    await checkAndIssueCert("u1", "c1");
    const [, renderData] = mockRenderCertificate.mock.calls[0];
    expect(renderData.studentName).toBe("Học sinh");
    expect(renderData.courseTitle).toBe("Khoá học");
  });

  it("retries code generation on collision until a free code is found", async () => {
    arrangeHappyPath();
    mockGenerateCertCode
      .mockReturnValueOnce("LH-DUPE-0001")
      .mockReturnValueOnce("LH-DUPE-0002")
      .mockReturnValueOnce("LH-FREE-0003");
    prismaMock.certificate.findUnique.mockImplementation(
      ({ where }: { where: { code?: string; userId_courseId?: unknown } }) => {
        if (where.userId_courseId) return Promise.resolve(null); // no existing cert
        if (where.code === "LH-DUPE-0001" || where.code === "LH-DUPE-0002") {
          return Promise.resolve({ id: "clash" });
        }
        return Promise.resolve(null);
      },
    );
    await checkAndIssueCert("u1", "c1");
    expect(mockGenerateCertCode).toHaveBeenCalledTimes(3);
    const [, renderData] = mockRenderCertificate.mock.calls[0];
    expect(renderData.code).toBe("LH-FREE-0003");
  });

  it("fetches logo/signature/upload bytes for custom-mode config", async () => {
    arrangeHappyPath();
    prismaMock.courseCertConfig.findUnique.mockResolvedValue({
      ...baseConfig,
      mode: "custom",
      logoKey: "logo-key",
      signatureKey: "sig-key",
      uploadKey: "upload-key",
      uploadType: "pdf",
    });
    mockGetCertAssetUrl.mockImplementation((key: string) => Promise.resolve(`https://r2/${key}`));
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    });
    vi.stubGlobal("fetch", fetchMock);

    await checkAndIssueCert("u1", "c1");

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const [renderOpts] = mockRenderCertificate.mock.calls[0];
    expect(renderOpts.mode).toBe("custom");
    expect(renderOpts.logoBytes).toBeInstanceOf(Buffer);
    expect(renderOpts.signatureBytes).toBeInstanceOf(Buffer);
    expect(renderOpts.uploadBytes).toBeInstanceOf(Buffer);
    vi.unstubAllGlobals();
  });

  it("validates custom template uploadKey with kind 'template' via real isCourseCertAssetKey", async () => {
    arrangeHappyPath();
    const actualStorage =
      await vi.importActual<typeof import("@/utils/cert-storage")>("@/utils/cert-storage");
    mockIsCourseCertAssetKey.mockImplementation(actualStorage.isCourseCertAssetKey);
    const uploadKey = "certs/templates/c1/template-1.png";
    prismaMock.courseCertConfig.findUnique.mockResolvedValue({
      ...baseConfig,
      mode: "custom",
      uploadKey,
      uploadType: "image",
    });
    mockGetCertAssetUrl.mockImplementation((key: string) => Promise.resolve(`https://r2/${key}`));
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      }),
    );

    await checkAndIssueCert("u1", "c1");

    expect(mockGetCertAssetUrl).toHaveBeenCalledWith(uploadKey);
    const [renderOpts] = mockRenderCertificate.mock.calls[0];
    expect(renderOpts.uploadBytes).toBeInstanceOf(Buffer);
    vi.unstubAllGlobals();
  });

  it("does not fetch a logo key that belongs to another course", async () => {
    arrangeHappyPath();
    prismaMock.courseCertConfig.findUnique.mockResolvedValue({
      ...baseConfig,
      logoKey: "certs/branding/c2/logo-1.png",
      signatureKey: "certs/branding/c1/signature-1.png",
    });
    mockIsCourseCertAssetKey.mockImplementation(
      (key: string, courseId: string, kind: "branding" | "template") => {
        const prefix = `certs/${kind === "branding" ? "branding" : "templates"}/${courseId}/`;
        return key.startsWith(prefix);
      },
    );
    mockGetCertAssetUrl.mockImplementation((key: string) => Promise.resolve(`https://r2/${key}`));
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    });
    vi.stubGlobal("fetch", fetchMock);

    await checkAndIssueCert("u1", "c1");

    const [renderOpts] = mockRenderCertificate.mock.calls[0];
    expect(renderOpts.logoBytes).toBeNull();
    expect(renderOpts.signatureBytes).toBeInstanceOf(Buffer);
    expect(mockGetCertAssetUrl).not.toHaveBeenCalledWith("certs/branding/c2/logo-1.png");
    expect(mockGetCertAssetUrl).toHaveBeenCalledWith("certs/branding/c1/signature-1.png");
    expect(prismaMock.certificate.create).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("skips fetching the upload asset in builtin mode even if uploadKey is set", async () => {
    arrangeHappyPath();
    prismaMock.courseCertConfig.findUnique.mockResolvedValue({
      ...baseConfig,
      mode: "builtin",
      uploadKey: "upload-key",
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    mockGetCertAssetUrl.mockResolvedValue(null);

    await checkAndIssueCert("u1", "c1");

    const [renderOpts] = mockRenderCertificate.mock.calls[0];
    expect(renderOpts.uploadBytes).toBeNull();
    vi.unstubAllGlobals();
  });

  it("returns null asset bytes when the asset URL cannot be resolved or fetch fails", async () => {
    arrangeHappyPath();
    prismaMock.courseCertConfig.findUnique.mockResolvedValue({
      ...baseConfig,
      logoKey: "logo-key",
      signatureKey: "sig-key",
    });
    mockGetCertAssetUrl.mockImplementation((key: string) =>
      key === "logo-key" ? Promise.resolve("https://r2/logo") : Promise.resolve("https://r2/sig"),
    );
    const fetchMock = vi.fn().mockResolvedValue({ ok: false });
    vi.stubGlobal("fetch", fetchMock);

    await checkAndIssueCert("u1", "c1");

    const [renderOpts] = mockRenderCertificate.mock.calls[0];
    expect(renderOpts.logoBytes).toBeNull();
    expect(renderOpts.signatureBytes).toBeNull();
    vi.unstubAllGlobals();
  });

  it("falls back to the brand's primary color when no accentColor is configured", async () => {
    arrangeHappyPath();
    prismaMock.courseCertConfig.findUnique.mockResolvedValue({ ...baseConfig, accentColor: null });
    await checkAndIssueCert("u1", "c1");
    const [renderOpts] = mockRenderCertificate.mock.calls[0];
    expect(typeof renderOpts.accentColor).toBe("string");
    expect(renderOpts.accentColor.length).toBeGreaterThan(0);
  });
});

describe("checkAndIssueCert — error swallow", () => {
  it("never throws; logs and returns when a step fails", async () => {
    prismaMock.certificate.findUnique.mockRejectedValueOnce(new Error("db down"));
    await expect(checkAndIssueCert("u1", "c1")).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith(
      "[cert-service] Failed to issue certificate:",
      expect.any(Error),
    );
  });

  it("swallows a render failure without creating a certificate row", async () => {
    arrangeHappyPath();
    mockRenderCertificate.mockRejectedValueOnce(new Error("pdf failed"));
    await expect(checkAndIssueCert("u1", "c1")).resolves.toBeUndefined();
    expect(prismaMock.certificate.create).not.toHaveBeenCalled();
  });
});
