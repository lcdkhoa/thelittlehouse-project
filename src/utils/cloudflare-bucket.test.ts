import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();
const S3ClientCtor = vi.fn().mockImplementation(function (this: { send: typeof send }) {
  this.send = send;
});

vi.mock("@aws-sdk/client-s3", () => {
  class DeleteObjectCommand {
    constructor(public input: unknown) {}
  }
  class GetObjectCommand {
    constructor(public input: unknown) {}
  }
  class HeadObjectCommand {
    constructor(public input: unknown) {}
  }
  class PutObjectCommand {
    constructor(public input: unknown) {}
  }
  class ListObjectsV2Command {
    constructor(public input: unknown) {}
  }
  return {
    S3Client: S3ClientCtor,
    DeleteObjectCommand,
    GetObjectCommand,
    HeadObjectCommand,
    PutObjectCommand,
    ListObjectsV2Command,
  };
});

const getSignedUrl = vi.fn();
vi.mock("@aws-sdk/s3-request-presigner", () => ({ getSignedUrl }));

const ORIGINAL_ENV = { ...process.env };

function resetModules() {
  vi.resetModules();
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV };
  delete process.env.CLOUDFLARE_R2_ACCESS_KEY_ID;
  delete process.env.CLOUDFLARE_R2_BUCKET;
  delete process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY;
  delete process.env.CLOUDFLARE_API_TOKEN;
  delete process.env.CLOUDFLARE_R2_URL;
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  resetModules();
});

describe("requireEnv-backed helpers", () => {
  it("getR2Bucket throws when CLOUDFLARE_R2_BUCKET is missing", async () => {
    const { getR2Bucket } = await import("./cloudflare-bucket");
    expect(() => getR2Bucket()).toThrow(/CLOUDFLARE_R2_BUCKET/);
  });

  it("getR2Bucket returns the trimmed bucket name", async () => {
    process.env.CLOUDFLARE_R2_BUCKET = "  my-bucket  ";
    const { getR2Bucket } = await import("./cloudflare-bucket");
    expect(getR2Bucket()).toBe("my-bucket");
  });
});

describe("getR2Client", () => {
  it("throws when access key id is missing", async () => {
    process.env.CLOUDFLARE_R2_URL = "https://example.r2.cloudflarestorage.com";
    process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "secret";
    const { getR2Client } = await import("./cloudflare-bucket");
    expect(() => getR2Client()).toThrow(/CLOUDFLARE_R2_ACCESS_KEY_ID/);
  });

  it("throws when neither R2_URL nor ACCOUNT_ID is set", async () => {
    process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "key";
    process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "secret";
    const { getR2Client } = await import("./cloudflare-bucket");
    expect(() => getR2Client()).toThrow(/Missing R2 endpoint/);
  });

  it("builds the endpoint from CLOUDFLARE_ACCOUNT_ID when URL is absent", async () => {
    process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "key";
    process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "secret";
    process.env.CLOUDFLARE_ACCOUNT_ID = "acct123";
    const { getR2Client } = await import("./cloudflare-bucket");
    getR2Client();
    expect(S3ClientCtor).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: "https://acct123.r2.cloudflarestorage.com" }),
    );
  });

  it("throws when no secret is derivable", async () => {
    process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "key";
    process.env.CLOUDFLARE_R2_URL = "https://example.r2.cloudflarestorage.com";
    const { getR2Client } = await import("./cloudflare-bucket");
    expect(() => getR2Client()).toThrow(/Missing R2 secret/);
  });

  it("derives the secret access key as sha256(CLOUDFLARE_API_TOKEN)", async () => {
    process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "key";
    process.env.CLOUDFLARE_R2_URL = "https://example.r2.cloudflarestorage.com";
    process.env.CLOUDFLARE_API_TOKEN = "cfat_abc123";
    const { getR2Client } = await import("./cloudflare-bucket");
    const { createHash } = await import("crypto");
    const expected = createHash("sha256").update("cfat_abc123").digest("hex");
    getR2Client();
    expect(S3ClientCtor).toHaveBeenCalledWith(
      expect.objectContaining({
        credentials: { accessKeyId: "key", secretAccessKey: expected },
      }),
    );
  });

  it("caches the client as a singleton across calls", async () => {
    process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "key";
    process.env.CLOUDFLARE_R2_URL = "https://example.r2.cloudflarestorage.com";
    process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "secret";
    const { getR2Client } = await import("./cloudflare-bucket");
    const a = getR2Client();
    const b = getR2Client();
    expect(a).toBe(b);
    expect(S3ClientCtor).toHaveBeenCalledTimes(1);
  });
});

describe("buildObjectKey", () => {
  it("joins folder and file name", async () => {
    const { buildObjectKey } = await import("./cloudflare-bucket");
    expect(buildObjectKey("courses/c1", "lessons/l1.json")).toBe("courses/c1/lessons/l1.json");
  });

  it("strips leading/trailing slashes and collapses empty segments", async () => {
    const { buildObjectKey } = await import("./cloudflare-bucket");
    expect(buildObjectKey("/courses/c1/", "//l1.json")).toBe("courses/c1/l1.json");
  });

  it("throws when the resulting key is empty", async () => {
    const { buildObjectKey } = await import("./cloudflare-bucket");
    expect(() => buildObjectKey("", "")).toThrow(/Object key is empty/);
  });
});

function setValidEnv() {
  process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "key";
  process.env.CLOUDFLARE_R2_URL = "https://example.r2.cloudflarestorage.com";
  process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "secret";
  process.env.CLOUDFLARE_R2_BUCKET = "bucket";
}

describe("deleteObject", () => {
  it("sends a DeleteObjectCommand for the given key", async () => {
    setValidEnv();
    send.mockResolvedValue({});
    const { deleteObject } = await import("./cloudflare-bucket");
    await deleteObject("courses/c1/lessons/l1.json");
    expect(send).toHaveBeenCalledOnce();
    const command = send.mock.calls[0][0];
    expect(command.input).toEqual({ Bucket: "bucket", Key: "courses/c1/lessons/l1.json" });
  });
});

describe("objectExists", () => {
  it("returns true when HEAD succeeds", async () => {
    setValidEnv();
    send.mockResolvedValue({});
    const { objectExists } = await import("./cloudflare-bucket");
    expect(await objectExists("k")).toBe(true);
  });

  it("returns false on NoSuchKey error name", async () => {
    setValidEnv();
    const err = new Error("nope");
    err.name = "NoSuchKey";
    send.mockRejectedValue(err);
    const { objectExists } = await import("./cloudflare-bucket");
    expect(await objectExists("k")).toBe(false);
  });

  it("returns false on NotFound error name", async () => {
    setValidEnv();
    const err = new Error("nope");
    err.name = "NotFound";
    send.mockRejectedValue(err);
    const { objectExists } = await import("./cloudflare-bucket");
    expect(await objectExists("k")).toBe(false);
  });

  it("returns false on a 404 metadata status code", async () => {
    setValidEnv();
    const err = new Error("nope") as Error & { $metadata: { httpStatusCode: number } };
    err.$metadata = { httpStatusCode: 404 };
    send.mockRejectedValue(err);
    const { objectExists } = await import("./cloudflare-bucket");
    expect(await objectExists("k")).toBe(false);
  });

  it("rethrows other errors", async () => {
    setValidEnv();
    const err = new Error("boom");
    send.mockRejectedValue(err);
    const { objectExists } = await import("./cloudflare-bucket");
    await expect(objectExists("k")).rejects.toThrow("boom");
  });

  it("rethrows a non-Error rejection as-is (not instanceof Error)", async () => {
    setValidEnv();
    send.mockRejectedValue("not-an-error-object");
    const { objectExists } = await import("./cloudflare-bucket");
    await expect(objectExists("k")).rejects.toBe("not-an-error-object");
  });
});

describe("objectSize (H3)", () => {
  it("trả ContentLength khi object tồn tại", async () => {
    setValidEnv();
    send.mockResolvedValue({ ContentLength: 5_242_880 });
    const { objectSize } = await import("./cloudflare-bucket");
    await expect(objectSize("courses/c1/attachments/a.pdf")).resolves.toBe(5_242_880);
  });

  it("trả null khi object không tồn tại (404/NotFound), không ném", async () => {
    setValidEnv();
    const err = new Error("nope") as Error & { $metadata: { httpStatusCode: number } };
    err.name = "NotFound";
    err.$metadata = { httpStatusCode: 404 };
    send.mockRejectedValue(err);
    const { objectSize } = await import("./cloudflare-bucket");
    await expect(objectSize("khong-co")).resolves.toBeNull();
  });

  it("trả null khi R2 không cho biết ContentLength", async () => {
    setValidEnv();
    send.mockResolvedValue({});
    const { objectSize } = await import("./cloudflare-bucket");
    await expect(objectSize("courses/c1/attachments/a.pdf")).resolves.toBeNull();
  });

  it("ném lại lỗi KHÁC 404 (mất quyền, mạng) — không được lặng lẽ coi là 'không có'", async () => {
    setValidEnv();
    const err = new Error("access denied") as Error & { $metadata: { httpStatusCode: number } };
    err.name = "AccessDenied";
    err.$metadata = { httpStatusCode: 403 };
    send.mockRejectedValue(err);
    const { objectSize } = await import("./cloudflare-bucket");
    await expect(objectSize("courses/c1/attachments/a.pdf")).rejects.toThrow();
  });
});

describe("getObjectText", () => {
  it("returns null when the object has no body", async () => {
    setValidEnv();
    send.mockResolvedValue({ Body: undefined });
    const { getObjectText } = await import("./cloudflare-bucket");
    expect(await getObjectText("k")).toBeNull();
  });

  it("transforms the body to a string", async () => {
    setValidEnv();
    send.mockResolvedValue({ Body: { transformToString: async () => "hello" } });
    const { getObjectText } = await import("./cloudflare-bucket");
    expect(await getObjectText("k")).toBe("hello");
  });

  it("returns null on NoSuchKey", async () => {
    setValidEnv();
    const err = new Error("nope");
    err.name = "NoSuchKey";
    send.mockRejectedValue(err);
    const { getObjectText } = await import("./cloudflare-bucket");
    expect(await getObjectText("k")).toBeNull();
  });

  it("rethrows other errors", async () => {
    setValidEnv();
    send.mockRejectedValue(new Error("boom"));
    const { getObjectText } = await import("./cloudflare-bucket");
    await expect(getObjectText("k")).rejects.toThrow("boom");
  });
});

// D-394. Audio là nhị phân; ép nó qua UTF-8 như `getObjectText` sẽ hỏng byte, nên
// đường ASR cần một hàm đọc bytes riêng.
describe("getObjectBytes", () => {
  it("trả Buffer đúng bytes của object", async () => {
    setValidEnv();
    send.mockResolvedValue({
      Body: { transformToByteArray: async () => new Uint8Array([1, 2, 255]) },
    });
    const { getObjectBytes } = await import("./cloudflare-bucket");
    expect(await getObjectBytes("k")).toEqual(Buffer.from([1, 2, 255]));
  });

  it("trả null khi object không có body", async () => {
    setValidEnv();
    send.mockResolvedValue({ Body: undefined });
    const { getObjectBytes } = await import("./cloudflare-bucket");
    expect(await getObjectBytes("k")).toBeNull();
  });

  it("trả null khi NoSuchKey", async () => {
    setValidEnv();
    const err = new Error("nope");
    err.name = "NoSuchKey";
    send.mockRejectedValue(err);
    const { getObjectBytes } = await import("./cloudflare-bucket");
    expect(await getObjectBytes("k")).toBeNull();
  });

  // Phân biệt "không có tệp" với "R2 hỏng" là điều kiện để tầng trên báo đúng lỗi:
  // nuốt lỗi mạng thành null sẽ hoá một sự cố hạ tầng thành "tệp không tồn tại".
  it("ném lại mọi lỗi khác", async () => {
    setValidEnv();
    send.mockRejectedValue(new Error("network down"));
    const { getObjectBytes } = await import("./cloudflare-bucket");
    await expect(getObjectBytes("k")).rejects.toThrow("network down");
  });
});

describe("audio helpers (D-192)", () => {
  it("publicUrlFor joins the public base and key without a double slash", async () => {
    process.env.CLOUDFLARE_R2_PUBLIC_URL = "https://media.example.com";
    const { publicUrlFor } = await import("./cloudflare-bucket");
    expect(publicUrlFor("courses/c1/audio/abc.mp3")).toBe(
      "https://media.example.com/courses/c1/audio/abc.mp3",
    );
  });

  it("publicUrlFor tolerates a trailing slash on the base and a leading slash on the key", async () => {
    process.env.CLOUDFLARE_R2_PUBLIC_URL = "https://media.example.com/";
    const { publicUrlFor } = await import("./cloudflare-bucket");
    expect(publicUrlFor("/audio/u1/x.mp3")).toBe("https://media.example.com/audio/u1/x.mp3");
  });

  it("publicUrlFor throws when the public base is unset", async () => {
    delete process.env.CLOUDFLARE_R2_PUBLIC_URL;
    const { publicUrlFor } = await import("./cloudflare-bucket");
    expect(() => publicUrlFor("k")).toThrow(/CLOUDFLARE_R2_PUBLIC_URL/);
  });

  it("buildAudioKey scopes to the course when courseId is given", async () => {
    const { buildAudioKey } = await import("./cloudflare-bucket");
    const key = buildAudioKey({ courseId: "c1", userId: "u1", ext: "mp3" });
    expect(key).toMatch(/^courses\/c1\/audio\/[a-z0-9]+\.mp3$/);
  });

  it("buildAudioKey scopes to the user when no courseId (bank)", async () => {
    const { buildAudioKey } = await import("./cloudflare-bucket");
    const key = buildAudioKey({ userId: "u1", ext: "m4a" });
    expect(key).toMatch(/^audio\/u1\/[a-z0-9]+\.m4a$/);
  });
});

describe("presignAudioPut", () => {
  it("returns a presigned PUT URL for the given key/content type", async () => {
    setValidEnv();
    getSignedUrl.mockResolvedValue("https://signed.example.com/put-url");
    const { presignAudioPut } = await import("./cloudflare-bucket");
    const url = await presignAudioPut("audio/u1/x.mp3", "audio/mpeg");
    expect(url).toBe("https://signed.example.com/put-url");
    expect(getSignedUrl).toHaveBeenCalledOnce();
    const [, command, options] = getSignedUrl.mock.calls[0];
    expect(command.input).toEqual({
      Bucket: "bucket",
      Key: "audio/u1/x.mp3",
      ContentType: "audio/mpeg",
    });
    expect(options).toEqual({ expiresIn: 600 });
  });
});

describe("listObjects", () => {
  it("returns an empty list when there are no contents", async () => {
    setValidEnv();
    send.mockResolvedValue({});
    const { listObjects } = await import("./cloudflare-bucket");
    expect(await listObjects("prefix/")).toEqual([]);
  });

  it("maps Contents to key/size, defaulting a missing Size to 0", async () => {
    setValidEnv();
    send.mockResolvedValue({
      Contents: [{ Key: "a.mp3", Size: 100 }, { Key: "b.mp3" }],
    });
    const { listObjects } = await import("./cloudflare-bucket");
    expect(await listObjects("prefix/")).toEqual([
      { key: "a.mp3", size: 100 },
      { key: "b.mp3", size: 0 },
    ]);
  });

  it("skips entries with no Key", async () => {
    setValidEnv();
    send.mockResolvedValue({ Contents: [{ Size: 5 }] });
    const { listObjects } = await import("./cloudflare-bucket");
    expect(await listObjects("prefix/")).toEqual([]);
  });

  it("follows continuation tokens until IsTruncated is false", async () => {
    setValidEnv();
    send
      .mockResolvedValueOnce({
        Contents: [{ Key: "a.mp3", Size: 1 }],
        IsTruncated: true,
        NextContinuationToken: "tok-1",
      })
      .mockResolvedValueOnce({
        Contents: [{ Key: "b.mp3", Size: 2 }],
        IsTruncated: false,
      });
    const { listObjects } = await import("./cloudflare-bucket");
    const result = await listObjects("prefix/");
    expect(result).toEqual([
      { key: "a.mp3", size: 1 },
      { key: "b.mp3", size: 2 },
    ]);
    expect(send).toHaveBeenCalledTimes(2);
    const secondCallCommand = send.mock.calls[1][0];
    expect(secondCallCommand.input).toMatchObject({ ContinuationToken: "tok-1" });
  });
});
