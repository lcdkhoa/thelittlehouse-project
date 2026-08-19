import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
// `AuthError` phải có trong mock: `handleApiError` làm `instanceof` với nó trên MỌI
// đường lỗi. Thiếu nó thì một `DomainError` nổ bên trong chính handler thay vì trả 429.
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
  return { AuthError, requireAuth: vi.fn(), isCourseTeacher: vi.fn() };
});
vi.mock("@/lib/asr-run", () => ({ runTranscription: vi.fn() }));

import { POST } from "./route";
import { isCourseTeacher, requireAuth } from "@/lib/auth";
import { runTranscription } from "@/lib/asr-run";
import { ASR_MAX_SECONDS } from "@/lib/asr";

const mockedAuth = vi.mocked(requireAuth);
const mockedIsCourseTeacher = vi.mocked(isCourseTeacher);
const mockedRun = vi.mocked(runTranscription);
const params = { params: Promise.resolve({ id: "m1" }) };

function makeReq(url = "http://x/api/media/assets/m1/transcribe"): NextRequest {
  return { headers: new Headers(), nextUrl: new URL(url), url } as unknown as NextRequest;
}

const ASSET = {
  id: "m1",
  kind: "AUDIO",
  url: "https://r2/a.mp3",
  providerKey: "audio/a.mp3",
  ownerId: "owner1",
  courseId: "c1",
  durationSec: 600,
  transcript: null,
  transcriptStatus: null,
  deletedAt: null,
};

/** Hai lần `aggregate` của `assertDailyBudget`: toàn hệ thống rồi tới chủ sở hữu. */
function budgetUsed(globalSec: number, ownerSec: number) {
  prismaMock.mediaAsset.aggregate
    .mockResolvedValueOnce({ _sum: { durationSec: globalSec } })
    .mockResolvedValueOnce({ _sum: { durationSec: ownerSec } });
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedAuth.mockResolvedValue({ id: "owner1", role: "teacher", email: "t@x.com" } as never);
  mockedIsCourseTeacher.mockResolvedValue(false);
  prismaMock.mediaAsset.findUnique.mockResolvedValue(ASSET as never);
  prismaMock.mediaAsset.update.mockResolvedValue({} as never);
  budgetUsed(0, 0);
});

describe("POST /api/media/assets/[id]/transcribe — bốn vai", () => {
  it("chủ khoá ⇒ 202 và job được khởi động", async () => {
    const res = await POST(makeReq(), params);

    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ success: true, data: { status: "PENDING" } });
    expect(mockedRun).toHaveBeenCalledWith("m1");
  });

  it("trợ giảng ACCEPTED ⇒ 202", async () => {
    mockedAuth.mockResolvedValue({ id: "co1", role: "teacher", email: "c@x.com" } as never);
    mockedIsCourseTeacher.mockResolvedValue(true);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(202);
  });

  it("admin ⇒ 202 mà không cần thuộc đội", async () => {
    mockedAuth.mockResolvedValue({ id: "adm", role: "admin", email: "a@x.com" } as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(202);
    expect(mockedIsCourseTeacher).not.toHaveBeenCalled();
  });

  it("học sinh ⇒ 403, không chạm DB", async () => {
    mockedAuth.mockResolvedValue({ id: "s1", role: "student", email: "s@x.com" } as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(403);
    expect(prismaMock.mediaAsset.findUnique).not.toHaveBeenCalled();
    expect(mockedRun).not.toHaveBeenCalled();
  });

  it("giáo viên ngoài đội ⇒ 404, không khởi động job", async () => {
    mockedAuth.mockResolvedValue({ id: "other", role: "teacher", email: "o@x.com" } as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(404);
    expect(mockedRun).not.toHaveBeenCalled();
  });
});

describe("POST transcribe — cổng chặn", () => {
  it("asset không tồn tại ⇒ 404", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(null as never);

    expect((await POST(makeReq(), params)).status).toBe(404);
  });

  it("không phải AUDIO ⇒ 400", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...ASSET, kind: "VIDEO" } as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "errors.asr.audioOnly" });
  });

  it("đang ở thùng rác ⇒ 409", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      ...ASSET,
      deletedAt: new Date(),
    } as never);

    expect((await POST(makeReq(), params)).status).toBe(409);
  });

  it("chưa có bits ⇒ 409", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...ASSET, providerKey: null } as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "errors.asr.noBits" });
  });

  it("đang PENDING ⇒ 409, không khởi động job thứ hai", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      ...ASSET,
      transcriptStatus: "PENDING",
    } as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "ASR_ALREADY_RUNNING" });
    expect(mockedRun).not.toHaveBeenCalled();
  });

  it("đang RUNNING ⇒ 409", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      ...ASSET,
      transcriptStatus: "RUNNING",
    } as never);

    expect((await POST(makeReq(), params)).status).toBe(409);
  });

  it("đã FAILED ⇒ cho chạy lại", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      ...ASSET,
      transcriptStatus: "FAILED",
    } as never);

    expect((await POST(makeReq(), params)).status).toBe(202);
  });

  // Ghi đè công sức gõ tay của giáo viên phải là hành động CÓ Ý.
  it("đã có transcript và KHÔNG có ?overwrite=1 ⇒ 409", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      ...ASSET,
      transcript: "loi giao vien tu go",
    } as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "ASR_TRANSCRIPT_EXISTS" });
    expect(mockedRun).not.toHaveBeenCalled();
  });

  it("đã có transcript và CÓ ?overwrite=1 ⇒ 202", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      ...ASSET,
      transcript: "loi giao vien tu go",
    } as never);

    const res = await POST(makeReq("http://x/api/media/assets/m1/transcribe?overwrite=1"), params);

    expect(res.status).toBe(202);
  });

  it("transcript chỉ toàn khoảng trắng KHÔNG tính là đã có", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...ASSET, transcript: "   " } as never);

    expect((await POST(makeReq(), params)).status).toBe(202);
  });

  it("dài hơn ASR_MAX_SECONDS ⇒ 413", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      ...ASSET,
      durationSec: ASR_MAX_SECONDS + 1,
    } as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ error: "ASR_FILE_TOO_LONG" });
  });

  // `durationSec` null là tệp cũ chưa từng đo. Không chặn được theo độ dài, và trần
  // byte trong `transcribeObject` là hàng rào duy nhất — nói ra chứ không giấu.
  it("durationSec null ⇒ vẫn cho chạy, cộng 0 vào hạn mức", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...ASSET, durationSec: null } as never);

    expect((await POST(makeReq(), params)).status).toBe(202);
  });

  it("hết hạn mức ngày ⇒ 429 và KHÔNG khởi động job", async () => {
    resetPrismaMock();
    prismaMock.mediaAsset.findUnique.mockResolvedValue(ASSET as never);
    prismaMock.mediaAsset.update.mockResolvedValue({} as never);
    budgetUsed(7200, 0);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: "ASR_DAILY_LIMIT" });
    expect(mockedRun).not.toHaveBeenCalled();
  });

  it("đóng dấu PENDING + mốc thời gian TRƯỚC khi trả về", async () => {
    await POST(makeReq(), params);

    expect(prismaMock.mediaAsset.update).toHaveBeenCalledWith({
      where: { id: "m1" },
      data: {
        transcriptStatus: "PENDING",
        transcriptError: null,
        transcriptRequestedAt: expect.any(Date),
      },
    });
  });
});
