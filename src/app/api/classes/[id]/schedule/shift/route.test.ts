import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock } from "../../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, requirePermission: vi.fn() };
});
vi.mock("@/lib/class-route-guard", () => ({ resolveClassCourse: vi.fn() }));
vi.mock("@/lib/class-schedule-write", () => ({ shiftClassSchedule: vi.fn() }));

import { AuthError, requirePermission } from "@/lib/auth";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { shiftClassSchedule } from "@/lib/class-schedule-write";
import { DomainError } from "@/lib/domain-error";
import { POST } from "./route";

const params = { params: Promise.resolve({ id: "clsA" }) };
const req = (body: unknown) =>
  new Request("http://x/api/classes/clsA/schedule/shift", {
    method: "POST",
    body: JSON.stringify(body),
  }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveClassCourse).mockResolvedValue({ courseId: "c1" });
  vi.mocked(requirePermission).mockResolvedValue({
    user: { id: "t1", role: "teacher", email: "t@x.com" },
  } as never);
  vi.mocked(shiftClassSchedule).mockResolvedValue({ updated: 3 } as never);
});

describe("POST /api/classes/[id]/schedule/shift — 4 vai (D-213)", () => {
  it.each([
    ["CHỦ KHOÁ", { id: "t1", role: "teacher" }],
    ["TRỢ GIẢNG", { id: "co1", role: "teacher" }],
    ["ADMIN", { id: "a1", role: "admin" }],
  ])("%s ⇒ 200", async (_label, user) => {
    vi.mocked(requirePermission).mockResolvedValue({ user } as never);
    const res = await POST(req({ days: 30 }), params);
    expect(res.status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith(expect.anything(), "update", "class", {
      courseId: "c1",
    });
  });

  it("HỌC SINH ⇒ 403", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new AuthError(403, "nope"));
    const res = await POST(req({ days: 30 }), params);
    expect(res.status).toBe(403);
    expect(shiftClassSchedule).not.toHaveBeenCalled();
  });

  it("S4: lớp không thuộc khoá ⇒ 404", async () => {
    vi.mocked(resolveClassCourse).mockRejectedValue(new DomainError("CLASS_NOT_FOUND", 404));
    const res = await POST(req({ days: 30 }), params);
    expect(res.status).toBe(404);
    expect(shiftClassSchedule).not.toHaveBeenCalled();
  });

  it("{ days: 0 } ⇒ 400", async () => {
    const res = await POST(req({ days: 0 }), params);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.fields.days).toBe("teach.class.schedule.shiftInvalid");
    expect(shiftClassSchedule).not.toHaveBeenCalled();
  });

  it("{ days: 30 } ⇒ 200 data.updated (kèm isAdmin)", async () => {
    const res = await POST(req({ days: 30 }), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.updated).toBe(3);
    expect(shiftClassSchedule).toHaveBeenCalledWith({
      classId: "clsA",
      days: 30,
      actorId: "t1",
      isAdmin: false,
    });

    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "a1", role: "admin", email: "a@x.com" },
    } as never);
    await POST(req({ days: 30 }), params);
    expect(shiftClassSchedule).toHaveBeenLastCalledWith(expect.objectContaining({ isAdmin: true }));
  });
});
