import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock } from "../../../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, requirePermission: vi.fn() };
});
vi.mock("@/lib/class-route-guard", () => ({ resolveClassCourse: vi.fn() }));
vi.mock("@/lib/class-schedule-write", () => ({ setClassOverride: vi.fn() }));

import { AuthError, requirePermission } from "@/lib/auth";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { setClassOverride } from "@/lib/class-schedule-write";
import { DomainError } from "@/lib/domain-error";
import { classOverrideSchema } from "@/lib/validation";
import { PUT } from "./route";

const paramsOf = (scope: string, targetId = "m1") => ({
  params: Promise.resolve({ id: "clsA", scope, targetId }),
});
const req = (body: unknown) =>
  new Request("http://x/api/classes/clsA/schedule/module/m1", {
    method: "PUT",
    body: JSON.stringify(body),
  }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveClassCourse).mockResolvedValue({ courseId: "c1" });
  vi.mocked(requirePermission).mockResolvedValue({
    user: { id: "t1", role: "teacher", email: "t@x.com" },
  } as never);
  vi.mocked(setClassOverride).mockResolvedValue({ ok: true } as never);
});

describe("PUT /api/classes/[id]/schedule/[scope]/[targetId] — 4 vai (D-213)", () => {
  it.each([
    ["CHỦ KHOÁ", { id: "t1", role: "teacher" }],
    ["TRỢ GIẢNG", { id: "co1", role: "teacher" }],
    ["ADMIN", { id: "a1", role: "admin" }],
  ])("%s ⇒ 200", async (_label, user) => {
    vi.mocked(requirePermission).mockResolvedValue({ user } as never);
    const res = await PUT(req({ window: { mode: "none" } }), paramsOf("module"));
    expect(res.status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith(expect.anything(), "update", "class", {
      courseId: "c1",
    });
  });

  it("HỌC SINH ⇒ 403", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new AuthError(403, "nope"));
    const res = await PUT(req({ window: { mode: "none" } }), paramsOf("module"));
    expect(res.status).toBe(403);
    expect(setClassOverride).not.toHaveBeenCalled();
  });

  it("S4: lớp không thuộc khoá ⇒ 404", async () => {
    vi.mocked(resolveClassCourse).mockRejectedValue(new DomainError("CLASS_NOT_FOUND", 404));
    const res = await PUT(req({ window: { mode: "none" } }), paramsOf("module"));
    expect(res.status).toBe(404);
    expect(setClassOverride).not.toHaveBeenCalled();
  });

  it("scope lạ ⇒ 404, không ghi", async () => {
    const res = await PUT(req({ window: { mode: "none" } }), paramsOf("quiz"));
    expect(res.status).toBe(404);
    expect(setClassOverride).not.toHaveBeenCalled();
  });

  it("window set không ngày ⇒ 400 + field key", async () => {
    const res = await PUT(req({ window: { mode: "set" } }), paramsOf("module"));
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.fields["window.availableFrom"]).toBe("teach.class.schedule.windowEmpty");
    expect(setClassOverride).not.toHaveBeenCalled();
  });

  it("body hợp lệ ⇒ setClassOverride nhận đúng tham số (kèm isAdmin)", async () => {
    const res = await PUT(req({ window: { mode: "none" } }), paramsOf("module"));
    expect(res.status).toBe(200);
    expect(setClassOverride).toHaveBeenCalledWith({
      classId: "clsA",
      scope: "module",
      targetId: "m1",
      actorId: "t1",
      isAdmin: false,
      window: { mode: "none" },
    });

    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "a1", role: "admin", email: "a@x.com" },
    } as never);
    await PUT(req({ window: { mode: "none" } }), paramsOf("module"));
    expect(setClassOverride).toHaveBeenLastCalledWith(expect.objectContaining({ isAdmin: true }));
  });

  it("body mang isAdmin: true và actorId giả từ non-admin không ghi đè được trường server", async () => {
    vi.spyOn(classOverrideSchema, "parse").mockReturnValueOnce({
      window: { mode: "none" },
      isAdmin: true,
      actorId: "x",
    } as never);
    const res = await PUT(req({ window: { mode: "none" } }), paramsOf("module"));
    expect(res.status).toBe(200);
    expect(setClassOverride).toHaveBeenCalledWith(
      expect.objectContaining({ isAdmin: false, actorId: "t1" }),
    );
  });
});
