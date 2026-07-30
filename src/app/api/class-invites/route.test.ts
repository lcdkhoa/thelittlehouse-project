import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, requireAuth: vi.fn() };
});

import { AuthError, requireAuth } from "@/lib/auth";
import { GET } from "./route";

const req = () => new Request("http://x/api/class-invites") as never;

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(requireAuth).mockResolvedValue({
    id: "u1",
    email: "s@x.com",
    role: "student",
  } as never);
});

describe("GET /api/class-invites", () => {
  it("chỉ trả lời mời PENDING của chính mình (lọc theo email)", async () => {
    prismaMock.classInvite.findMany.mockResolvedValue([
      {
        id: "inv1",
        classId: "cls1",
        courseId: "c1",
        status: "PENDING",
        createdAt: new Date("2026-07-01"),
        class: {
          title: "Lớp sáng",
          status: "ACTIVE",
          course: { title: "Toán", slug: "toan" },
        },
      },
    ]);
    const res = await GET(req());
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toEqual([
      expect.objectContaining({
        id: "inv1",
        classTitle: "Lớp sáng",
        courseTitle: "Toán",
        courseSlug: "toan",
      }),
    ]);
    expect(prismaMock.classInvite.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          email: "s@x.com",
          status: "PENDING",
          class: { kind: "MANAGED", status: "ACTIVE" },
        },
      }),
    );
  });

  it("lời mời trỏ tới lớp ENDED hoặc OPEN không nằm trong payload (lọc ở where)", async () => {
    prismaMock.classInvite.findMany.mockResolvedValue([]);
    await GET(req());
    const where = vi.mocked(prismaMock.classInvite.findMany).mock.calls[0]![0].where;
    expect(where.class).toEqual({ kind: "MANAGED", status: "ACTIVE" });
  });

  it("chưa đăng nhập ⇒ 401", async () => {
    vi.mocked(requireAuth).mockRejectedValue(new AuthError(401, "Authentication required"));
    expect((await GET(req())).status).toBe(401);
  });

  it("không rò lời mời người khác — where luôn khóa email của session", async () => {
    prismaMock.classInvite.findMany.mockResolvedValue([]);
    await GET(req());
    const where = vi.mocked(prismaMock.classInvite.findMany).mock.calls[0]![0].where;
    expect(where.email).toBe("s@x.com");
    expect(where).not.toHaveProperty("email", "other@x.com");
  });
});
