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
vi.mock("@/lib/live-session-class", () => ({
  resolveSessionClassId: vi.fn(async (_courseId: string, id: string | null) => id ?? null),
}));

import { DELETE, PATCH } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { deleteLiveSessionReminder, upsertLiveSessionReminder } from "@/lib/notifications";
import { resolveSessionClassId } from "@/lib/live-session-class";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedUpsertReminder = vi.mocked(upsertLiveSessionReminder);
const mockedDeleteReminder = vi.mocked(deleteLiveSessionReminder);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "sess1" }) };

/** The session context row the handler selects for authz + reminder rebuild. */
function sessionRow(courseOverrides: Record<string, unknown> = {}) {
  return {
    id: "sess1",
    courseId: "c1",
    title: "Buổi 1",
    url: "https://meet/x",
    note: null,
    startsAt: new Date("2999-01-01T10:00:00Z"),
    durationMinutes: 60,
    course: {
      title: "Khóa A",
      slug: "khoa-a",
      ownerId: "u-teacher",
      owner: { tier: "free" },
      ...courseOverrides,
    },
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

  it("applies every provided field and derives ctaUrl/publishAt=now when the new time is imminent", async () => {
    prismaMock.liveSession.findUnique.mockResolvedValue(sessionRow());
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.liveSession.update.mockResolvedValue({ id: "sess1" });

    // startsAt only 5 min out (still passes the ">now" guard) → reminderAt
    // (startsAt - 30min) lands in the past, so publishAt must fall back to "now".
    const soon = new Date(Date.now() + 5 * 60_000);
    const res = await PATCH(
      makeReq({
        title: "Buổi 1 (mới)",
        url: "https://new.example.com/room",
        note: "ghi chú",
        startsAt: soon.toISOString(),
        durationMinutes: 90,
      }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { id: "sess1" } });
    expect(prismaMock.liveSession.update).toHaveBeenCalledWith({
      where: { id: "sess1" },
      data: expect.objectContaining({
        title: "Buổi 1 (mới)",
        url: "https://new.example.com/room",
        note: "ghi chú",
        durationMinutes: 90,
      }),
    });
    // The course keeps its slug → ctaUrl resolves by slug, not id.
    expect(mockedUpsertReminder).toHaveBeenCalledWith(
      expect.objectContaining({ ctaUrl: "/courses/khoa-a" }),
    );
    const call = mockedUpsertReminder.mock.calls[0][0];
    // publishAt fell back to "now" (not the past reminderAt) — within a small tolerance.
    expect(Math.abs(call.publishAt.getTime() - Date.now())).toBeLessThan(5000);
  });

  it("falls back to the session's own title/id-based URL when unchanged, and honours an explicit null note", async () => {
    // No slug on the course → ctaUrl must fall back to the course id.
    prismaMock.liveSession.findUnique.mockResolvedValue(sessionRow({ slug: null }));
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.liveSession.update.mockResolvedValue({ id: "sess1" });

    // title/startsAt/url/durationMinutes all omitted; note explicitly cleared.
    const res = await PATCH(makeReq({ note: null }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { id: "sess1" } });
    expect(prismaMock.liveSession.update).toHaveBeenCalledWith({
      where: { id: "sess1" },
      // An omitted durationMinutes stays omitted: the schema's `.default(60)`
      // belongs to create only, so editing the note can't quietly reset a
      // 90-minute session to 60 (D-279).
      data: { note: null },
    });
    // Reminder body/ctaUrl fall back to the session's own title + course id.
    expect(mockedUpsertReminder).toHaveBeenCalledWith(
      expect.objectContaining({
        ctaUrl: "/courses/c1",
        body: expect.stringContaining("Buổi 1"),
      }),
    );
  });

  it("maps a 403 from requirePermission", async () => {
    prismaMock.liveSession.findUnique.mockResolvedValue(sessionRow());
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await PATCH(makeReq({ title: "x" }), params);
    expect(res.status).toBe(403);
    expect(prismaMock.liveSession.update).not.toHaveBeenCalled();
  });
});

describe("PATCH classId (P3-5)", () => {
  it("đổi sang lớp khác ⇒ kiểm lớp mới, lưu, nhắc chuyển theo", async () => {
    prismaMock.liveSession.findUnique.mockResolvedValue({ ...sessionRow(), classId: null });
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.liveSession.update.mockResolvedValue({ id: "sess1" });

    const res = await PATCH(makeReq({ classId: "clsA" }), params);

    expect(res.status).toBe(200);
    expect(resolveSessionClassId).toHaveBeenCalledWith("c1", "clsA");
    expect(prismaMock.liveSession.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ classId: "clsA" }) }),
    );
    expect(mockedUpsertReminder).toHaveBeenCalledWith(expect.objectContaining({ classId: "clsA" }));
  });

  it("không gửi classId ⇒ giữ lớp cũ (kể cả lớp đã ENDED), không kiểm lại", async () => {
    prismaMock.liveSession.findUnique.mockResolvedValue({ ...sessionRow(), classId: "clsOld" });
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.liveSession.update.mockResolvedValue({ id: "sess1" });

    await PATCH(makeReq({ title: "Đổi tên" }), params);

    expect(resolveSessionClassId).not.toHaveBeenCalled();
    expect(prismaMock.liveSession.update.mock.calls[0][0].data).not.toHaveProperty("classId");
    expect(mockedUpsertReminder).toHaveBeenCalledWith(
      expect.objectContaining({ classId: "clsOld" }),
    );
  });

  it("gửi lại đúng lớp hiện tại ⇒ không kiểm lại (sửa buổi của lớp đã ENDED vẫn được)", async () => {
    prismaMock.liveSession.findUnique.mockResolvedValue({ ...sessionRow(), classId: "clsOld" });
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.liveSession.update.mockResolvedValue({ id: "sess1" });

    const res = await PATCH(makeReq({ classId: "clsOld", title: "x" }), params);

    expect(res.status).toBe(200);
    expect(resolveSessionClassId).not.toHaveBeenCalled();
  });

  it("đổi về cả khoá (classId null) ⇒ lưu null và nhắc chuyển về cả khoá", async () => {
    prismaMock.liveSession.findUnique.mockResolvedValue({ ...sessionRow(), classId: "clsA" });
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.liveSession.update.mockResolvedValue({ id: "sess1" });

    await PATCH(makeReq({ classId: null }), params);

    expect(prismaMock.liveSession.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ classId: null }) }),
    );
    expect(mockedUpsertReminder).toHaveBeenCalledWith(expect.objectContaining({ classId: null }));
  });

  it("lớp mới không hợp lệ ⇒ lỗi của resolveSessionClassId, không ghi gì", async () => {
    const { DomainError } = await import("@/lib/domain-error");
    prismaMock.liveSession.findUnique.mockResolvedValue({ ...sessionRow(), classId: null });
    mockedRequirePermission.mockResolvedValue(ctx as never);
    vi.mocked(resolveSessionClassId).mockRejectedValueOnce(new DomainError("CLASS_NOT_FOUND", 404));

    const res = await PATCH(makeReq({ classId: "other-course-class" }), params);

    expect(res.status).toBe(404);
    expect(prismaMock.liveSession.update).not.toHaveBeenCalled();
    expect(mockedUpsertReminder).not.toHaveBeenCalled();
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
    expect(mockedDeleteReminder).toHaveBeenCalledWith("sess1");
    expect(prismaMock.liveSession.delete).toHaveBeenCalledWith({ where: { id: "sess1" } });
  });

  it("returns 404 when the session is missing", async () => {
    prismaMock.liveSession.findUnique.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
    expect(prismaMock.liveSession.delete).not.toHaveBeenCalled();
  });

  it("500s when the delete fails", async () => {
    prismaMock.liveSession.findUnique.mockResolvedValue(sessionRow());
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.liveSession.delete.mockRejectedValue(new Error("db down"));

    const res = await DELETE(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(500);
    expect(body.success).toBe(false);
  });
});
