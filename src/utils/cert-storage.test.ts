import { beforeEach, describe, expect, it, vi } from "vitest";

const { send, getSignedUrl } = vi.hoisted(() => ({ send: vi.fn(), getSignedUrl: vi.fn() }));

vi.mock("./cloudflare-bucket", () => ({
  deleteObject: vi.fn(),
  getR2Bucket: () => "test-bucket",
  getR2Client: () => ({ send }),
}));

vi.mock("@aws-sdk/s3-request-presigner", () => ({ getSignedUrl }));

import {
  brandingKey,
  certAssetPrefix,
  certFileKey,
  deleteCertFile,
  getCertAssetUrl,
  getCertDownloadUrl,
  isCourseCertAssetKey,
  templateKey,
  uploadCertAsset,
  uploadCertPdf,
} from "./cert-storage";
import { deleteObject } from "./cloudflare-bucket";

const mockedDeleteObject = vi.mocked(deleteObject);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("key builders", () => {
  it("certFileKey", () => {
    expect(certFileKey("cert1")).toBe("certs/issued/cert1.pdf");
  });

  it("brandingKey embeds courseId + kind + ext with a random uuid", () => {
    const key = brandingKey("c1", "logo", "png");
    expect(key).toMatch(/^certs\/branding\/c1\/logo-[0-9a-f-]{36}\.png$/);
  });

  it("templateKey embeds courseId + ext with a random uuid", () => {
    const key = templateKey("c1", "docx");
    expect(key).toMatch(/^certs\/templates\/c1\/template-[0-9a-f-]{36}\.docx$/);
  });
});

describe("certAssetPrefix", () => {
  it("builds the branding prefix", () => {
    expect(certAssetPrefix("c1", "branding")).toBe("certs/branding/c1/");
  });

  it("builds the template prefix", () => {
    expect(certAssetPrefix("c1", "template")).toBe("certs/templates/c1/");
  });
});

describe("isCourseCertAssetKey", () => {
  it("accepts an own-course branding key", () => {
    expect(isCourseCertAssetKey("certs/branding/c1/logo-1.png", "c1", "branding")).toBe(true);
  });

  it("rejects the same key for another course", () => {
    expect(isCourseCertAssetKey("certs/branding/c1/logo-1.png", "c2", "branding")).toBe(false);
  });

  it("rejects an issued certificate key", () => {
    expect(isCourseCertAssetKey("certs/issued/x.pdf", "c1", "branding")).toBe(false);
  });

  it("rejects a template key checked as branding", () => {
    expect(isCourseCertAssetKey("certs/templates/c1/template-1.pdf", "c1", "branding")).toBe(false);
  });

  it("rejects traversal segments", () => {
    expect(isCourseCertAssetKey("certs/branding/c1/../../x", "c1", "branding")).toBe(false);
  });

  it("rejects a remainder containing .. without a slash", () => {
    expect(isCourseCertAssetKey("certs/branding/c1/..", "c1", "branding")).toBe(false);
    expect(isCourseCertAssetKey("certs/branding/c1/logo..png", "c1", "branding")).toBe(false);
  });

  it("rejects nested paths", () => {
    expect(isCourseCertAssetKey("certs/branding/c1/a/b.png", "c1", "branding")).toBe(false);
  });

  it("rejects the bare prefix", () => {
    expect(isCourseCertAssetKey("certs/branding/c1/", "c1", "branding")).toBe(false);
  });

  it("rejects a prefix that only shares a string prefix with the course id", () => {
    expect(isCourseCertAssetKey("certs/branding/c10/logo-1.png", "c1", "branding")).toBe(false);
  });
});

describe("uploadCertPdf", () => {
  it("PUTs the pdf at the cert key and returns it", async () => {
    send.mockResolvedValue({});
    const buf = Buffer.from("pdf-bytes");
    const key = await uploadCertPdf("cert1", buf);
    expect(key).toBe("certs/issued/cert1.pdf");
    expect(send).toHaveBeenCalledOnce();
    const command = send.mock.calls[0][0];
    expect(command.input).toEqual({
      Bucket: "test-bucket",
      Key: "certs/issued/cert1.pdf",
      Body: buf,
      ContentType: "application/pdf",
    });
  });
});

describe("uploadCertAsset", () => {
  it("PUTs an arbitrary asset at the given key", async () => {
    send.mockResolvedValue({});
    const buf = Buffer.from("img");
    await uploadCertAsset("certs/branding/c1/logo-x.png", buf, "image/png");
    const command = send.mock.calls[0][0];
    expect(command.input).toEqual({
      Bucket: "test-bucket",
      Key: "certs/branding/c1/logo-x.png",
      Body: buf,
      ContentType: "image/png",
    });
  });
});

describe("getCertDownloadUrl", () => {
  it("returns a signed url with the download name in the disposition header", async () => {
    getSignedUrl.mockResolvedValue("https://signed.example/cert.pdf");
    const url = await getCertDownloadUrl("certs/issued/cert1.pdf", "My Cert.pdf");
    expect(url).toBe("https://signed.example/cert.pdf");
    const command = getSignedUrl.mock.calls[0][1];
    expect(command.input.ResponseContentDisposition).toBe('attachment; filename="My Cert.pdf"');
    expect(getSignedUrl.mock.calls[0][2]).toEqual({ expiresIn: 3600 });
  });

  it("returns null when the object doesn't exist (NoSuchKey)", async () => {
    const err = new Error("nope");
    err.name = "NoSuchKey";
    getSignedUrl.mockRejectedValue(err);
    expect(await getCertDownloadUrl("missing", "f.pdf")).toBeNull();
  });

  it("rethrows other errors", async () => {
    getSignedUrl.mockRejectedValue(new Error("boom"));
    await expect(getCertDownloadUrl("k", "f.pdf")).rejects.toThrow("boom");
  });
});

describe("getCertAssetUrl", () => {
  it("returns a signed url for the asset key", async () => {
    getSignedUrl.mockResolvedValue("https://signed.example/logo.png");
    expect(await getCertAssetUrl("certs/branding/c1/logo-x.png")).toBe(
      "https://signed.example/logo.png",
    );
  });

  it("returns null on NoSuchKey", async () => {
    const err = new Error("nope");
    err.name = "NoSuchKey";
    getSignedUrl.mockRejectedValue(err);
    expect(await getCertAssetUrl("missing")).toBeNull();
  });

  it("rethrows other errors", async () => {
    getSignedUrl.mockRejectedValue(new Error("boom"));
    await expect(getCertAssetUrl("k")).rejects.toThrow("boom");
  });
});

describe("deleteCertFile", () => {
  it("delegates to deleteObject", async () => {
    mockedDeleteObject.mockResolvedValue(undefined);
    await deleteCertFile("certs/issued/cert1.pdf");
    expect(mockedDeleteObject).toHaveBeenCalledWith("certs/issued/cert1.pdf");
  });
});
