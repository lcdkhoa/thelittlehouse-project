import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, requirePermission: vi.fn() };
});
vi.mock("@/lib/class-lifecycle", () => ({ removeFromClass: vi.fn() }));
vi.mock("@/lib/class-route-guard", () => ({ resolveClassCourse: vi.fn() }));

import { AuthError, requirePermission } from "@/lib/auth";
import { removeFromClass } from "@/lib/class-lifecycle";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { DomainError } from "@/lib/domain-error";
import { DELETE } from "./route";

const params = { params: Promise.resolve({ id: "cls1", userId: "u1" }) };
const req = () =>
  new Request("http://x/api/classes/cls1/members/u1", { method: "DELETE" }) as never;

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(resolveClassCourse).mockResolvedValue({ courseId: "c1" });
  vi.mocked(requirePermission).mockResolvedValue({
    user: { id: "t1", role: "teacher", email: "t@x.com" },
  } as never);
});

describe("DELETE /api/classes/[id]/members/[userId] — 4 vai (D-213)", () => {
  it("CHỦ KHÓA gỡ được", async () => {
    vi.mocked(removeFromClass).mockResolvedValue({ removed: true });
    const res = await DELETE(req(), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ removed: true });
    expect(removeFromClass).toHaveBeenCalledWith({ classId: "cls1", userId: "u1" });
    expect(requirePermission).toHaveBeenCalledWith(expect.anything(), "delete", "class", {
      courseId: "c1",
    });
  });

  it("TRỢ GIẢNG ACCEPTED gỡ được", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "co1", role: "teacher", email: "co@x.com" },
    } as never);
    vi.mocked(removeFromClass).mockResolvedValue({ removed: true });
    expect((await DELETE(req(), params)).status).toBe(200);
  });

  it("ADMIN gỡ được", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "a1", role: "admin", email: "a@x.com" },
    } as never);
    vi.mocked(removeFromClass).mockResolvedValue({ removed: true });
    expect((await DELETE(req(), params)).status).toBe(200);
  });

  it("HỌC VIÊN ⇒ 403", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new AuthError(403, "nope"));
    expect((await DELETE(req(), params)).status).toBe(403);
  });

  it("người không ở trong lớp ⇒ {removed:false} 200 (idempotent)", async () => {
    vi.mocked(removeFromClass).mockResolvedValue({ removed: false });
    const res = await DELETE(req(), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ removed: false });
  });

  it("lớp OPEN ⇒ 403", async () => {
    vi.mocked(removeFromClass).mockRejectedValue(new DomainError("CLASS_OPEN_IMMUTABLE", 403));
    expect((await DELETE(req(), params)).status).toBe(403);
  });
});
