import { beforeEach, describe, expect, it, vi } from "vitest";

const { send, getSignedUrl } = vi.hoisted(() => ({ send: vi.fn(), getSignedUrl: vi.fn() }));

vi.mock("./cloudflare-bucket", () => ({
  deleteObject: vi.fn(),
  getObjectText: vi.fn(),
  getR2Bucket: () => "test-bucket",
  getR2Client: () => ({ send }),
}));

vi.mock("@aws-sdk/s3-request-presigner", () => ({ getSignedUrl }));

import {
  copySubmissionObject,
  deleteSubmissionContent,
  getSubmissionFileUrl,
  isSubmissionFileKey,
  putSubmissionObject,
  readSubmissionContent,
  readSubmissionObject,
  submissionContentKey,
  submissionFileKey,
  submissionLegacyKey,
  submissionVersionKey,
  uploadSubmissionFile,
  writeSubmissionContent,
} from "./submission-content";
import { deleteObject, getObjectText } from "./cloudflare-bucket";

const mockedGetObjectText = vi.mocked(getObjectText);
const mockedDeleteObject = vi.mocked(deleteObject);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("submissionContentKey", () => {
  it("builds the R2 key", () => {
    expect(submissionContentKey("c1", "a1", "u1")).toBe("courses/c1/submissions/a1/u1.json");
  });
});

describe("readSubmissionContent", () => {
  it("returns null when the object is absent", async () => {
    mockedGetObjectText.mockResolvedValue(null);
    expect(await readSubmissionContent("c1", "a1", "u1")).toBeNull();
    expect(mockedGetObjectText).toHaveBeenCalledWith("courses/c1/submissions/a1/u1.json");
  });

  it("parses stored JSON", async () => {
    mockedGetObjectText.mockResolvedValue('{"type":"doc"}');
    expect(await readSubmissionContent("c1", "a1", "u1")).toEqual({ type: "doc" });
  });

  it("returns null on malformed JSON", async () => {
    mockedGetObjectText.mockResolvedValue("{not json");
    expect(await readSubmissionContent("c1", "a1", "u1")).toBeNull();
  });
});

describe("writeSubmissionContent", () => {
  it("PUTs the serialized content at the key", async () => {
    send.mockResolvedValue({});
    await writeSubmissionContent("c1", "a1", "u1", { hello: "world" });
    const command = send.mock.calls[0][0];
    expect(command.input.Key).toBe("courses/c1/submissions/a1/u1.json");
    expect(command.input.Bucket).toBe("test-bucket");
    expect(command.input.Body).toBe(JSON.stringify({ hello: "world" }));
    expect(command.input.ContentType).toBe("application/json");
  });

  it("serializes null content when content is undefined", async () => {
    send.mockResolvedValue({});
    await writeSubmissionContent("c1", "a1", "u1", undefined);
    const command = send.mock.calls[0][0];
    expect(command.input.Body).toBe("null");
  });
});

describe("deleteSubmissionContent", () => {
  it("deletes the object at the key", async () => {
    mockedDeleteObject.mockResolvedValue(undefined);
    await deleteSubmissionContent("c1", "a1", "u1");
    expect(mockedDeleteObject).toHaveBeenCalledWith("courses/c1/submissions/a1/u1.json");
  });
});

describe("submissionFileKey", () => {
  it("builds a flat key and sanitizes path separators from the file name", () => {
    const key = submissionFileKey("c1", "a1", "u1", "some/weird\\name.pdf");
    expect(key).toMatch(/^courses\/c1\/submissions\/a1\/u1\/files\/\d+-some_weird_name\.pdf$/);
  });

  it("falls back to 'file' when the sanitized name is empty", () => {
    const key = submissionFileKey("c1", "a1", "u1", "   ");
    expect(key).toMatch(/^courses\/c1\/submissions\/a1\/u1\/files\/\d+-file$/);
  });
});

describe("uploadSubmissionFile", () => {
  it("PUTs the file body at the given key", async () => {
    send.mockResolvedValue({});
    const buf = Buffer.from("file-bytes");
    await uploadSubmissionFile(
      "courses/c1/submissions/a1/u1/files/1-x.pdf",
      buf,
      "application/pdf",
    );
    const command = send.mock.calls[0][0];
    expect(command.input).toEqual({
      Bucket: "test-bucket",
      Key: "courses/c1/submissions/a1/u1/files/1-x.pdf",
      Body: buf,
      ContentType: "application/pdf",
    });
  });
});

describe("getSubmissionFileUrl", () => {
  it("returns a signed url with the download name in the disposition header", async () => {
    getSignedUrl.mockResolvedValue("https://signed.example/x.pdf");
    const url = await getSubmissionFileUrl("k", "My File.pdf");
    expect(url).toBe("https://signed.example/x.pdf");
    const command = getSignedUrl.mock.calls[0][1];
    expect(command.input.ResponseContentDisposition).toBe('attachment; filename="My File.pdf"');
  });

  it("returns null on NoSuchKey", async () => {
    const err = new Error("nope");
    err.name = "NoSuchKey";
    getSignedUrl.mockRejectedValue(err);
    expect(await getSubmissionFileUrl("missing", "f.pdf")).toBeNull();
  });

  it("rethrows other errors", async () => {
    getSignedUrl.mockRejectedValue(new Error("boom"));
    await expect(getSubmissionFileUrl("k", "f.pdf")).rejects.toThrow("boom");
  });
});

describe("isSubmissionFileKey", () => {
  it("returns true for a valid key matching the exact course, assignment, and user prefix", () => {
    const validKey = "courses/c1/submissions/a1/u1/files/1729000000-doc.pdf";
    expect(isSubmissionFileKey(validKey, "c1", "a1", "u1")).toBe(true);
  });

  it("returns false for keys with path traversal or belonging to different course/assignment/user", () => {
    expect(
      isSubmissionFileKey("courses/c2/submissions/a1/u1/files/1-doc.pdf", "c1", "a1", "u1"),
    ).toBe(false);
    expect(
      isSubmissionFileKey("courses/c1/submissions/a2/u1/files/1-doc.pdf", "c1", "a1", "u1"),
    ).toBe(false);
    expect(
      isSubmissionFileKey("courses/c1/submissions/a1/u2/files/1-doc.pdf", "c1", "a1", "u1"),
    ).toBe(false);
    expect(isSubmissionFileKey("courses/c1/lessons/l1.json", "c1", "a1", "u1")).toBe(false);
    expect(
      isSubmissionFileKey("courses/c1/submissions/a1/u1/files/../l1.json", "c1", "a1", "u1"),
    ).toBe(false);
    expect(isSubmissionFileKey("courses/c1/submissions/a1/u1/files/", "c1", "a1", "u1")).toBe(
      false,
    );
    expect(isSubmissionFileKey(123 as unknown as string, "c1", "a1", "u1")).toBe(false);
  });
});

describe("submissionLegacyKey", () => {
  it("trùng khoá cũ của bản nộp hiện hành", () => {
    expect(submissionLegacyKey("c1", "a1", "u1")).toBe("courses/c1/submissions/a1/u1.json");
  });
});

describe("submissionVersionKey", () => {
  it("ghép khoá bất biến của từng bản nộp", () => {
    expect(submissionVersionKey("c1", "a1", "u1", "ver-1")).toBe(
      "courses/c1/submissions/a1/u1/versions/ver-1.json",
    );
  });
});

describe("putSubmissionObject", () => {
  it("PUTs JSON tại đúng khoá được truyền vào", async () => {
    send.mockResolvedValue({});
    await putSubmissionObject("courses/c1/submissions/a1/u1/versions/v1.json", { type: "doc" });
    const command = send.mock.calls[0][0];
    expect(command.input).toEqual({
      Bucket: "test-bucket",
      Key: "courses/c1/submissions/a1/u1/versions/v1.json",
      Body: JSON.stringify({ type: "doc" }),
      ContentType: "application/json",
    });
  });
});

describe("copySubmissionObject", () => {
  it("trả false và không ghi gì khi object nguồn không tồn tại", async () => {
    mockedGetObjectText.mockResolvedValue(null);
    expect(await copySubmissionObject("legacy.json", "versions/v1.json")).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it("chép nguyên văn nội dung sang khoá đích", async () => {
    mockedGetObjectText.mockResolvedValue('{"type":"doc"}');
    send.mockResolvedValue({});
    expect(await copySubmissionObject("legacy.json", "versions/v1.json")).toBe(true);
    const command = send.mock.calls[0][0];
    expect(command.input.Key).toBe("versions/v1.json");
    expect(command.input.Body).toBe('{"type":"doc"}');
    expect(command.input.ContentType).toBe("application/json");
  });
});

describe("readSubmissionObject", () => {
  it("parse JSON của một khoá bất kỳ", async () => {
    mockedGetObjectText.mockResolvedValue('{"type":"doc"}');
    expect(await readSubmissionObject("versions/v1.json")).toEqual({ type: "doc" });
  });

  it("trả null khi object thiếu", async () => {
    mockedGetObjectText.mockResolvedValue(null);
    expect(await readSubmissionObject("versions/v1.json")).toBeNull();
  });
});
