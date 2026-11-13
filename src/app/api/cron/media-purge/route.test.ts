import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

const mockReportError = vi.fn();
vi.mock("@/lib/observability", () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
  logEvent: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/notifications", () => ({ createTransactionalNotification: vi.fn() }));
vi.mock("@/lib/media-trash", async () => {
  const actual = await vi.importActual<typeof import("@/lib/media-trash")>("@/lib/media-trash");
  // Giữ nguyên hằng số thật (7/5/50) — chỉ thay đường xoá bits.
  return { ...actual, purgeAsset: vi.fn().mockResolvedValue({ refs: [], hiddenCount: 0 }) };
});

import { GET } from "./route";
import { purgeAsset } from "@/lib/media-trash";
import { createTransactionalNotification } from "@/lib/notifications";

function makeReq(auth?: string | null): NextRequest {
  const headers = new Headers();
  if (auth) headers.set("authorization", `Bearer ${auth}`);
  return { headers } as unknown as NextRequest;
}

/** Hai lượt findMany theo thứ tự: [0] cần cảnh báo, [1] tới hạn purge. */
function queue(warn: unknown[], purge: unknown[]) {
  prismaMock.mediaAsset.findMany
    .mockResolvedValueOnce(warn as never)
    .mockResolvedValueOnce(purge as never);
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(purgeAsset).mockResolvedValue({ refs: [], hiddenCount: 0 });
  vi.stubEnv("CRON_SECRET", "sekret");
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/media-purge", () => {
  it("thiếu CRON_SECRET ⇒ 401 (không bao giờ để cron destructive mở)", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await GET(makeReq(null))).status).toBe(401);
    expect(prismaMock.mediaAsset.findMany).not.toHaveBeenCalled();
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });

  it("sai secret ⇒ 401", async () => {
    expect((await GET(makeReq("wrong"))).status).toBe(401);
    expect(prismaMock.mediaAsset.findMany).not.toHaveBeenCalled();
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });

  it("cảnh báo ở ngày thứ 5 và stamp purgeWarnedAt để không gửi lại mỗi ngày", async () => {
    queue([{ id: "m1", ownerId: "u1", name: "a.png" }], []);

    const body = await (await GET(makeReq("sekret"))).json();

    expect(body.data.warned).toBe(1);
    expect(createTransactionalNotification).toHaveBeenCalledTimes(1);
    expect(prismaMock.mediaAsset.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["m1"] } },
      data: { purgeWarnedAt: expect.any(Date) },
    });
    // Chỉ những row CHƯA từng cảnh báo mới được chọn.
    expect(prismaMock.mediaAsset.findMany.mock.calls[0][0].where.purgeWarnedAt).toBeNull();
    expect(prismaMock.cronRun.create).toHaveBeenCalled();
  });

  it("không có gì để cảnh báo ⇒ không stamp, không gửi thông báo", async () => {
    queue([], []);
    const body = await (await GET(makeReq("sekret"))).json();
    expect(body.data).toEqual({ warned: 0, purged: 0, reported: 0, failed: 0 });
    expect(prismaMock.mediaAsset.updateMany).not.toHaveBeenCalled();
    expect(createTransactionalNotification).not.toHaveBeenCalled();
  });

  it("gộp nhiều file của cùng owner thành MỘT thông báo", async () => {
    queue(
      [
        { id: "m1", ownerId: "u1", name: "a.png" },
        { id: "m2", ownerId: "u1", name: "b.png" },
        { id: "m3", ownerId: "u2", name: "c.png" },
      ],
      [],
    );

    const body = await (await GET(makeReq("sekret"))).json();

    expect(body.data.warned).toBe(3);
    // 2 owner ⇒ 2 thông báo, không phải 3.
    expect(createTransactionalNotification).toHaveBeenCalledTimes(2);
  });

  it("KHÔNG purge row chưa được cảnh báo, và KHÔNG purge row vừa cảnh báo < 24h", async () => {
    queue([], []);
    await GET(makeReq("sekret"));

    const purgeWhere = prismaMock.mediaAsset.findMany.mock.calls[1][0].where;
    expect(purgeWhere.purgeWarnedAt).toEqual({ not: null, lte: expect.any(Date) });
    expect(purgeWhere.deletedAt).toEqual({ not: null, lte: expect.any(Date) });
  });

  it("bỏ qua asset mồ côi (ownerId null) — không có ai để cảnh báo", async () => {
    queue([], []);
    await GET(makeReq("sekret"));
    expect(prismaMock.mediaAsset.findMany.mock.calls[0][0].where.ownerId).toEqual({ not: null });
    expect(prismaMock.mediaAsset.findMany.mock.calls[1][0].where.ownerId).toEqual({ not: null });
  });

  it("giới hạn lô 50 vì Vercel cắt function ở 300s", async () => {
    queue([], []);
    await GET(makeReq("sekret"));
    expect(prismaMock.mediaAsset.findMany.mock.calls[0][0].take).toBe(50);
    expect(prismaMock.mediaAsset.findMany.mock.calls[1][0].take).toBe(50);
  });

  it("purge row còn ref ⇒ thông báo BÁO LỖ kèm danh sách bài học", async () => {
    queue(
      [],
      [
        {
          id: "m9",
          ownerId: "u1",
          name: "v.mp4",
          kind: "VIDEO",
          bunnyVideoId: "bv",
          url: null,
          providerKey: null,
        },
      ],
    );
    vi.mocked(purgeAsset).mockResolvedValue({
      refs: [{ kind: "lesson", label: "Bài 3" }],
      hiddenCount: 0,
    } as never);

    const body = await (await GET(makeReq("sekret"))).json();

    expect(body.data.purged).toBe(1);
    expect(body.data.reported).toBe(1);
    expect(purgeAsset).toHaveBeenCalledWith(
      { id: "m9", kind: "VIDEO", bunnyVideoId: "bv", url: null, providerKey: null },
      // Người nhận thông báo là OWNER ⇒ chỉ nêu tên những nơi họ xem được.
      { userId: "u1", isAdmin: false },
    );
    expect(vi.mocked(createTransactionalNotification).mock.calls.at(-1)?.[0].body).toContain(
      "Bài 3",
    );
  });

  it("báo lỗ kể cả khi MỌI nơi đang dùng đều bị ẩn khỏi owner", async () => {
    // Ref chéo chủ sở hữu (sau restore): owner không xem được nơi nào, nhưng nội
    // dung VẪN vừa hổng ⇒ im lặng là xoá nốt dấu vết cuối cùng.
    queue(
      [],
      [
        {
          id: "m9",
          ownerId: "u1",
          name: "v.mp4",
          kind: "IMAGE",
          bunnyVideoId: null,
          url: "u",
          providerKey: "pk",
        },
      ],
    );
    vi.mocked(purgeAsset).mockResolvedValue({ refs: [], hiddenCount: 2 } as never);

    const body = await (await GET(makeReq("sekret"))).json();

    expect(body.data.reported).toBe(1);
    expect(vi.mocked(createTransactionalNotification).mock.calls.at(-1)?.[0].body).toContain(
      "2 nơi khác",
    );
  });

  it("purge row KHÔNG còn ref ⇒ xoá im lặng, không làm phiền owner", async () => {
    queue(
      [],
      [
        {
          id: "m9",
          ownerId: "u1",
          name: "v.mp4",
          kind: "IMAGE",
          bunnyVideoId: null,
          url: "u",
          providerKey: "pk",
        },
      ],
    );

    const body = await (await GET(makeReq("sekret"))).json();

    expect(body.data).toMatchObject({ purged: 1, reported: 0 });
    expect(createTransactionalNotification).not.toHaveBeenCalled();
  });

  it("một asset purge lỗi KHÔNG làm chết cả lượt chạy", async () => {
    const row = (id: string) => ({
      id,
      ownerId: "u1",
      name: `${id}.png`,
      kind: "IMAGE",
      bunnyVideoId: null,
      url: id,
      providerKey: id,
    });
    queue([], [row("m1"), row("m2")]);
    vi.mocked(purgeAsset)
      .mockRejectedValueOnce(new Error("provider down"))
      .mockResolvedValueOnce({ refs: [] } as never);

    const res = await GET(makeReq("sekret"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.purged).toBe(1);
    expect(body.data.failed).toBe(1);
    expect(mockReportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ source: "cron", level: "warn", route: "media-purge" }),
    );
  });
});
