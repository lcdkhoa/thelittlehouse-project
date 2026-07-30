import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, requireAdmin: vi.fn() };
});
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { logAdminAction } from "@/lib/admin-audit";
import { AuthError, requireAdmin } from "@/lib/auth";
import { PATCH } from "./route";

const params = { params: Promise.resolve({ id: "u1" }) };
const req = (body: unknown) =>
  new Request("http://x/api/admin/users/u1/seats", {
    method: "PATCH",
    body: JSON.stringify(body),
  }) as never;
const admin = { id: "a1", email: "admin@x.com", role: "admin" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-07-30T00:00:00.000Z"));
  vi.mocked(requireAdmin).mockResolvedValue(admin as never);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("PATCH /api/admin/users/[id]/seats", () => {
  it("admin cấp 40 ghế trong 60 ngày ⇒ gán tuyệt đối + hạn = now+60d", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u1",
      email: "t@x.com",
      bonusSeats: 0,
      bonusSeatsExpiresAt: null,
    });
    const expiresAt = new Date("2026-09-28T00:00:00.000Z"); // +60d
    prismaMock.user.update.mockResolvedValue({
      bonusSeats: 40,
      bonusSeatsExpiresAt: expiresAt,
    });

    const res = await PATCH(req({ seats: 40, days: 60, reason: "pilot class" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({
      bonusSeats: 40,
      bonusSeatsExpiresAt: expiresAt.toISOString(),
    });
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: { bonusSeats: 40, bonusSeatsExpiresAt: expiresAt },
      select: { bonusSeats: true, bonusSeatsExpiresAt: true },
    });
  });

  it("seats: 0 THU HỒI (gán tuyệt đối, không cộng dồn)", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u1",
      email: "t@x.com",
      bonusSeats: 40,
      bonusSeatsExpiresAt: new Date("2026-09-01"),
    });
    prismaMock.user.update.mockResolvedValue({
      bonusSeats: 0,
      bonusSeatsExpiresAt: null,
    });

    const res = await PATCH(req({ seats: 0, days: 1, reason: "revoke grant" }), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ bonusSeats: 0, bonusSeatsExpiresAt: null });
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { bonusSeats: 0, bonusSeatsExpiresAt: null },
      }),
    );
  });

  it("thiếu days ⇒ 400", async () => {
    expect((await PATCH(req({ seats: 10, reason: "x" }), params)).status).toBe(400);
  });

  it("thiếu reason ⇒ 400", async () => {
    expect((await PATCH(req({ seats: 10, days: 30 }), params)).status).toBe(400);
  });

  it("KHÔNG phải admin (teacher) ⇒ 403", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new AuthError(403, "Admin access required"));
    expect((await PATCH(req({ seats: 10, days: 30, reason: "x" }), params)).status).toBe(403);
  });

  it("chưa đăng nhập ⇒ 401", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new AuthError(401, "Authentication required"));
    expect((await PATCH(req({ seats: 10, days: 30, reason: "x" }), params)).status).toBe(401);
  });

  it("user không tồn tại ⇒ 404", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    expect((await PATCH(req({ seats: 10, days: 30, reason: "x" }), params)).status).toBe(404);
  });

  it("F5: body JSON hỏng ⇒ 400", async () => {
    const bad = new Request("http://x/api/admin/users/u1/seats", {
      method: "PATCH",
      body: "{bad",
      headers: { "Content-Type": "application/json" },
    }) as never;
    expect((await PATCH(bad, params)).status).toBe(400);
  });

  it("ghi AdminAuditLog với action=user.seats, resource=seat_grant, có reason", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u1",
      email: "t@x.com",
      bonusSeats: 0,
      bonusSeatsExpiresAt: null,
    });
    prismaMock.user.update.mockResolvedValue({
      bonusSeats: 40,
      bonusSeatsExpiresAt: new Date("2026-09-28T00:00:00.000Z"),
    });

    await PATCH(req({ seats: 40, days: 60, reason: "pilot class" }), params);

    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "user.seats",
        resource: "seat_grant",
        targetId: "u1",
        targetLabel: "t@x.com",
        detail: expect.objectContaining({
          from: 0,
          to: 40,
          days: 60,
          reason: "pilot class",
        }),
      }),
    );
  });
});
