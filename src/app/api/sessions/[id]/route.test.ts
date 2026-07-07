import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for PATCH|DELETE /api/sessions/[id] — live-session edit/delete, owner or
 * co-teacher. Mocks prisma + auth + the notification reminder side-effects.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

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
  return { AuthError, requirePermission: vi.fn() };
});

vi.mock("@/lib/notifications", () => ({
  upsertLiveSessionReminder: vi.fn(),
  deleteLiveSessionReminder: vi.fn(),
}));

import { DELETE, PATCH } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { deleteLiveSessionReminder, upsertLiveSessionReminder } from "@/lib/notifications";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedUpsertReminder = vi.mocked(upsertLiveSessionReminder);
const mockedDeleteReminder = vi.mocked(deleteLiveSessionReminder);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "sess1" }) };

/** The session context row the handler selects for authz + reminder rebuild. */
function sessionRow() {
  return {
    id: "sess1",
    courseId: "c1",
    title: "Buổi 1",
    url: "https://meet/x",
    note: null,
    startsAt: new Date("2999-01-01T10:00:00Z"),
    durationMinutes: 60,
    course: { title: "Khóa A", slug: "khoa-a", ownerId: "u-teacher", owner: { tier: "free" } },
  };
}
const ctx = { user: { id: "u-teacher", role: "teacher" } };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("PATCH /api/sessions/[id]", () => {
  it("updates the session and re-upserts the reminder", async () => {
    prismaMock.liveSession.findUnique.mockResolvedValue(sessionRow());
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.liveSession.update.mockResolvedValue({ id: "sess1" });

    const res = await PATCH(makeReq({ title: "Buổi 1 (đổi tên)" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { id: "sess1" } });
    expect(prismaMock.liveSession.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "sess1" } }),
    );
    expect(mockedUpsertReminder).toHaveBeenCalledOnce();
  });

  it("returns 404 when the session is missing", async () => {
    prismaMock.liveSession.findUnique.mockResolvedValue(null);

    const res = await PATCH(makeReq({ title: "x" }), params);
    expect(res.status).toBe(404);
    expect(mockedRequirePermission).not.toHaveBeenCalled();
  });

  it("rejects a startsAt in the past (400)", async () => {
    prismaMock.liveSession.findUnique.mockResolvedValue(sessionRow());
    mockedRequirePermission.mockResolvedValue(ctx as never);

    const res = await PATCH(makeReq({ startsAt: "2000-01-01T00:00:00Z" }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("STARTS_AT_FUTURE");
    expect(prismaMock.liveSession.update).not.toHaveBeenCalled();
  });

  it("maps a 403 from requirePermission", async () => {
    prismaMock.liveSession.findUnique.mockResolvedValue(sessionRow());
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await PATCH(makeReq({ title: "x" }), params);
    expect(res.status).toBe(403);
    expect(prismaMock.liveSession.update).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/sessions/[id]", () => {
  it("deletes the reminder then the session", async () => {
    prismaMock.liveSession.findUnique.mockResolvedValue(sessionRow());
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.liveSession.delete.mockResolvedValue({ id: "sess1" });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { deleted: true } });
    expect(mockedDeleteReminder).toHaveBeenCalledWith("c1", "sess1");
    expect(prismaMock.liveSession.delete).toHaveBeenCalledWith({ where: { id: "sess1" } });
  });

  it("returns 404 when the session is missing", async () => {
    prismaMock.liveSession.findUnique.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
    expect(prismaMock.liveSession.delete).not.toHaveBeenCalled();
  });
});
