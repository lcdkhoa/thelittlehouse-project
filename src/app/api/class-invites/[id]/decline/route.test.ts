import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, requireAuth: vi.fn() };
});

import { AuthError, requireAuth } from "@/lib/auth";
import { POST } from "./route";

const params = { params: Promise.resolve({ id: "inv1" }) };
const req = () =>
  new Request("http://x/api/class-invites/inv1/decline", { method: "POST" }) as never;

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(requireAuth).mockResolvedValue({
    id: "u1",
    email: "s@x.com",
    role: "student",
  } as never);
  prismaMock.classInvite.findUnique.mockResolvedValue({
    id: "inv1",
    email: "s@x.com",
    status: "PENDING",
  });
  prismaMock.classInvite.update.mockResolvedValue({ id: "inv1", status: "DECLINED" });
});

describe("POST /api/class-invites/[id]/decline", () => {
  it("đúng người ⇒ 200 và status=DECLINED", async () => {
    const res = await POST(req(), params);
    expect(res.status).toBe(200);
    expect(prismaMock.classInvite.update).toHaveBeenCalledWith({
      where: { id: "inv1" },
      data: { status: "DECLINED", respondedAt: expect.any(Date) },
    });
  });

  it("người khác email ⇒ 403", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      id: "u2",
      email: "other@x.com",
      role: "student",
    } as never);
    expect((await POST(req(), params)).status).toBe(403);
    expect(prismaMock.classInvite.update).not.toHaveBeenCalled();
  });

  it("chưa đăng nhập ⇒ 401", async () => {
    vi.mocked(requireAuth).mockRejectedValue(new AuthError(401, "Authentication required"));
    expect((await POST(req(), params)).status).toBe(401);
  });

  it("lời mời không tồn tại ⇒ 404", async () => {
    prismaMock.classInvite.findUnique.mockResolvedValue(null);
    expect((await POST(req(), params)).status).toBe(404);
  });

  it("đã trả lời rồi ⇒ 409", async () => {
    prismaMock.classInvite.findUnique.mockResolvedValue({
      id: "inv1",
      email: "s@x.com",
      status: "ACCEPTED",
    });
    expect((await POST(req(), params)).status).toBe(409);
  });
});
