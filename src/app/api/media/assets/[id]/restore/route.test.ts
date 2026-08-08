import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
// `AuthError` phải nằm trong mock vì handleApiError làm `instanceof` với nó trên
// MỌI nhánh lỗi.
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
  return { AuthError, requireAuth: vi.fn() };
});

import { requireAuth } from "@/lib/auth";
import { POST } from "./route";

const mockedAuth = vi.mocked(requireAuth);
const params = { params: Promise.resolve({ id: "m1" }) };
const req = () =>
  ({ headers: new Headers(), nextUrl: new URL("http://x/r") }) as unknown as NextRequest;

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedAuth.mockResolvedValue({ id: "u1", role: "teacher", email: "t@x.com" } as never);
});

describe("POST /api/media/assets/[id]/restore", () => {
  it("xoá cả deletedAt, deletedById và purgeWarnedAt", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "u1",
      deletedAt: new Date("2026-08-05"),
    });
    const res = await POST(req(), params);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { restored: true } });
    // purgeWarnedAt phải reset: nếu giữ lại, lần bỏ vào thùng rác sau sẽ bị purge
    // mà không có cảnh báo nào (cron chỉ purge row đã cảnh báo).
    expect(prismaMock.mediaAsset.update).toHaveBeenCalledWith({
      where: { id: "m1" },
      data: { deletedAt: null, deletedById: null, purgeWarnedAt: null },
    });
  });

  it("row chưa ở thùng rác ⇒ 409", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "u1",
      deletedAt: null,
    });
    const res = await POST(req(), params);
    expect(res.status).toBe(409);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("student ⇒ 403, không truy vấn gì", async () => {
    mockedAuth.mockResolvedValue({ id: "s1", role: "student", email: "s@x" } as never);
    expect((await POST(req(), params)).status).toBe(403);
    expect(prismaMock.mediaAsset.findUnique).not.toHaveBeenCalled();
  });

  it("giáo viên khác (kể cả co-teacher ACCEPTED) ⇒ 404, không lộ sự tồn tại", async () => {
    mockedAuth.mockResolvedValue({ id: "u2", role: "teacher", email: "c@x" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "u1",
      deletedAt: new Date(),
    });
    expect((await POST(req(), params)).status).toBe(404);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("admin khôi phục được asset của người khác (D-196)", async () => {
    mockedAuth.mockResolvedValue({ id: "a1", role: "admin", email: "a@x" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "u1",
      deletedAt: new Date(),
    });
    expect((await POST(req(), params)).status).toBe(200);
  });

  it("asset không tồn tại ⇒ 404", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(null);
    expect((await POST(req(), params)).status).toBe(404);
  });
});
