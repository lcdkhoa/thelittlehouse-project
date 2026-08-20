import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
// `AuthError` phải có trong mock: `handleApiError` làm `instanceof` với nó trên MỌI
// đường lỗi, thiếu nó thì một lỗi Zod nổ bên trong chính handler thay vì trả 400.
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

import { POST } from "./route";
import { isCourseTeacher, requireAuth } from "@/lib/auth";

const mockedAuth = vi.mocked(requireAuth);
const mockedIsCourseTeacher = vi.mocked(isCourseTeacher);
const params = { params: Promise.resolve({ id: "m1" }) };
const makeReq = () => ({ headers: new Headers() }) as unknown as NextRequest;

const AUDIO = {
  id: "m1",
  kind: "AUDIO",
  url: "https://r2/a.mp3",
  status: "UPLOADING",
  ownerId: "owner1",
  courseId: "c1",
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedAuth.mockResolvedValue({ id: "owner1", role: "teacher", email: "t@x.com" } as never);
  mockedIsCourseTeacher.mockResolvedValue(false);
  prismaMock.mediaAsset.update.mockResolvedValue({} as never);
});

describe("POST /api/media/assets/[id]/complete", () => {
  it("chủ khoá đóng dấu READY được", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(AUDIO as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { status: "READY" } });
    expect(prismaMock.mediaAsset.update).toHaveBeenCalledWith({
      where: { id: "m1" },
      data: { status: "READY" },
    });
  });

  it("trợ giảng ACCEPTED cũng đóng dấu được", async () => {
    mockedAuth.mockResolvedValue({ id: "co1", role: "teacher", email: "c@x.com" } as never);
    mockedIsCourseTeacher.mockResolvedValue(true);
    prismaMock.mediaAsset.findUnique.mockResolvedValue(AUDIO as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(200);
  });

  it("admin đóng dấu được mà không cần thuộc đội", async () => {
    mockedAuth.mockResolvedValue({ id: "adm", role: "admin", email: "a@x.com" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue(AUDIO as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(200);
    expect(mockedIsCourseTeacher).not.toHaveBeenCalled();
  });

  it("học sinh bị 403", async () => {
    mockedAuth.mockResolvedValue({ id: "s1", role: "student", email: "s@x.com" } as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(403);
    expect(prismaMock.mediaAsset.findUnique).not.toHaveBeenCalled();
  });

  it("giáo viên không thuộc đội nào bị 404", async () => {
    mockedAuth.mockResolvedValue({ id: "other", role: "teacher", email: "o@x.com" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue(AUDIO as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(404);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("asset không tồn tại ⇒ 404", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(null as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(404);
  });

  // Vòng đời VIDEO do Bunny đóng dấu qua `media/video/[id]/status` (D-199). Cho route
  // này chạm vào video là tạo ra người thứ hai quyết định cùng một trạng thái.
  it("VIDEO bị 400 — vòng đời đó thuộc về Bunny", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...AUDIO, kind: "VIDEO" } as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "errors.media.completeAudioOnly" });
  });

  it("chưa có url ⇒ 409, vì chưa có bits nào để mà sẵn sàng", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...AUDIO, url: null } as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "errors.media.completeNoBits" });
  });

  // Client gọi route này trong khối try/catch không chặn, nên gọi trùng là chuyện
  // bình thường — nó phải im lặng trả 200 chứ không được coi là lỗi.
  it("gọi lại trên row ĐÃ READY vẫn 200 và không ghi DB thêm lần nữa", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...AUDIO, status: "READY" } as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(200);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("row đang FAILED cũng được kéo về READY khi bits đã có thật", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...AUDIO, status: "FAILED" } as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(200);
    expect(prismaMock.mediaAsset.update).toHaveBeenCalled();
  });
});
