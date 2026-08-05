import { describe, it, expect, vi, beforeEach } from "vitest";

const { getSignedUrl } = vi.hoisted(() => ({
  getSignedUrl: vi.fn(async () => "https://signed.example/x"),
}));

vi.mock("./cloudflare-bucket", () => ({
  getR2Client: vi.fn(() => ({})),
  getR2Bucket: vi.fn(() => "bucket"),
  buildObjectKey: (folder: string, name: string) => `${folder}/${name}`,
  objectExists: vi.fn(async () => true),
  deleteObject: vi.fn(async () => undefined),
}));
vi.mock("@aws-sdk/s3-request-presigner", () => ({ getSignedUrl }));

import {
  buildAttachmentKey,
  presignAttachmentPut,
  presignAttachmentGet,
} from "./attachment-content";

beforeEach(() => vi.clearAllMocks());

describe("buildAttachmentKey", () => {
  it("đặt tệp dưới prefix riêng theo khoá học", () => {
    const key = buildAttachmentKey({ courseId: "c1", ext: "pdf" });
    expect(key.startsWith("courses/c1/attachments/")).toBe(true);
    expect(key.endsWith(".pdf")).toBe(true);
  });

  it("sinh key khác nhau mỗi lần gọi (không đoán được, không ghi đè nhau)", () => {
    const a = buildAttachmentKey({ courseId: "c1", ext: "pdf" });
    const b = buildAttachmentKey({ courseId: "c1", ext: "pdf" });
    expect(a).not.toBe(b);
  });

  it("KHÔNG nhúng tên file do người dùng đặt vào key", () => {
    const key = buildAttachmentKey({ courseId: "c1", ext: "pdf" });
    expect(key).not.toContain(" ");
    expect(key).not.toContain("..");
  });
});

describe("presign", () => {
  it("PUT hết hạn sau 10 phút", async () => {
    await presignAttachmentPut("k", "application/pdf");
    expect(getSignedUrl.mock.calls[0][2]).toEqual({ expiresIn: 600 });
  });

  it("GET hết hạn sau 5 phút và buộc tải về", async () => {
    await presignAttachmentGet("k", "bài giảng.pdf");
    expect(getSignedUrl.mock.calls[0][2]).toEqual({ expiresIn: 300 });
    const cmd = getSignedUrl.mock.calls[0][1] as { input: Record<string, string> };
    expect(cmd.input.ResponseContentDisposition).toContain("attachment");
    expect(cmd.input.ResponseContentDisposition).toContain("filename*=UTF-8''");
  });
});
