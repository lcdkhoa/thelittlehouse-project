import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("./prisma", () => ({ prisma: prismaMock }));

import { loadAssetTranscripts } from "./audio-transcript-server";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("loadAssetTranscripts", () => {
  it("maps each url to its asset transcript", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([
      { url: "https://r2/a.mp3", transcript: "hello" },
    ] as never);

    const map = await loadAssetTranscripts(["https://r2/a.mp3"]);

    expect(map.get("https://r2/a.mp3")).toBe("hello");
  });

  it("skips the query entirely when there is no url to look up", async () => {
    const map = await loadAssetTranscripts([null, undefined, ""]);

    expect(map.size).toBe(0);
    expect(prismaMock.mediaAsset.findMany).not.toHaveBeenCalled();
  });

  it("de-duplicates urls so a clip reused across questions is fetched once", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([] as never);

    await loadAssetTranscripts(["https://r2/a.mp3", "https://r2/a.mp3"]);

    const arg = prismaMock.mediaAsset.findMany.mock.calls[0]?.[0] as {
      where: { url: { in: string[] } };
    };
    expect(arg.where.url.in).toEqual(["https://r2/a.mp3"]);
  });

  it("omits assets with no transcript rather than mapping them to empty strings", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([
      { url: "https://r2/a.mp3", transcript: null },
      { url: "https://r2/b.mp3", transcript: "   " },
    ] as never);

    const map = await loadAssetTranscripts(["https://r2/a.mp3", "https://r2/b.mp3"]);

    expect(map.size).toBe(0);
  });

  it("trims the stored transcript", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([
      { url: "https://r2/a.mp3", transcript: "  hello  " },
    ] as never);

    const map = await loadAssetTranscripts(["https://r2/a.mp3"]);

    expect(map.get("https://r2/a.mp3")).toBe("hello");
  });
});
