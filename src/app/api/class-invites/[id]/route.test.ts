import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, requirePermission: vi.fn() };
});
vi.mock("@/lib/class-route-guard", () => ({ resolveClassCourse: vi.fn() }));

import { AuthError, requirePermission } from "@/lib/auth";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { DELETE } from "./route";

const params = { params: Promise.resolve({ id: "inv1" }) };
const req = () => new Request("http://x/api/class-invites/inv1", { method: "DELETE" }) as never;

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(resolveClassCourse).mockResolvedValue({ courseId: "c1" });
  vi.mocked(requirePermission).mockResolvedValue({
    user: { id: "t1", role: "teacher", email: "t@x.com" },
  } as never);
  prismaMock.classInvite.findUnique.mockResolvedValue({ id: "inv1", classId: "cls1" });
});

describe("DELETE /api/class-invites/[id] — thu hồi — 4 vai (D-213)", () => {
  it("CHỦ KHÓA thu hồi được", async () => {
    prismaMock.classInvite.delete.mockResolvedValue({ id: "inv1" });
    const res = await DELETE(req(), params);
    expect(res.status).toBe(200);
    expect(resolveClassCourse).toHaveBeenCalledWith("cls1");
    expect(requirePermission).toHaveBeenCalledWith(expect.anything(), "delete", "class", {
      courseId: "c1",
    });
  });

  it("TRỢ GIẢNG ACCEPTED thu hồi được", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "co1", role: "teacher", email: "co@x.com" },
    } as never);
    prismaMock.classInvite.delete.mockResolvedValue({ id: "inv1" });
    expect((await DELETE(req(), params)).status).toBe(200);
  });

  it("ADMIN thu hồi được", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "a1", role: "admin", email: "a@x.com" },
    } as never);
    prismaMock.classInvite.delete.mockResolvedValue({ id: "inv1" });
    expect((await DELETE(req(), params)).status).toBe(200);
  });

  it("HỌC VIÊN ⇒ 403", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new AuthError(403, "nope"));
    expect((await DELETE(req(), params)).status).toBe(403);
  });

  it("lời mời không tồn tại ⇒ 404", async () => {
    prismaMock.classInvite.findUnique.mockResolvedValue(null);
    expect((await DELETE(req(), params)).status).toBe(404);
    expect(requirePermission).not.toHaveBeenCalled();
  });
});
