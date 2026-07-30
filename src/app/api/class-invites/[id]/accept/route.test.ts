import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, requireAuth: vi.fn() };
});
vi.mock("@/lib/class-invite-service", () => ({ acceptClassInvite: vi.fn() }));

import { AuthError, requireAuth } from "@/lib/auth";
import { acceptClassInvite } from "@/lib/class-invite-service";
import { DomainError } from "@/lib/domain-error";
import { POST } from "./route";

const params = { params: Promise.resolve({ id: "inv1" }) };
const req = () =>
  new Request("http://x/api/class-invites/inv1/accept", { method: "POST" }) as never;

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(requireAuth).mockResolvedValue({
    id: "u1",
    email: "s@x.com",
    role: "student",
  } as never);
  vi.mocked(acceptClassInvite).mockResolvedValue({ classId: "cls1", courseId: "c1" });
});

describe("POST /api/class-invites/[id]/accept", () => {
  it("học viên đúng email ⇒ 200", async () => {
    const res = await POST(req(), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ classId: "cls1", courseId: "c1" });
    expect(acceptClassInvite).toHaveBeenCalledWith("inv1", expect.objectContaining({ id: "u1" }));
  });

  it("học viên khác email ⇒ 403", async () => {
    vi.mocked(acceptClassInvite).mockRejectedValue(new DomainError("CLASS_INVITE_NOT_YOURS", 403));
    expect((await POST(req(), params)).status).toBe(403);
  });

  it("role teacher ⇒ 403 (S7a / D-150)", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      id: "t1",
      email: "t@x.com",
      role: "teacher",
    } as never);
    vi.mocked(acceptClassInvite).mockRejectedValue(new DomainError("TEACHERS_CANNOT_ENROLL", 403));
    expect((await POST(req(), params)).status).toBe(403);
  });

  it("chưa đăng nhập ⇒ 401", async () => {
    vi.mocked(requireAuth).mockRejectedValue(new AuthError(401, "Authentication required"));
    expect((await POST(req(), params)).status).toBe(401);
  });

  it("lời mời đã trả lời ⇒ 409", async () => {
    vi.mocked(acceptClassInvite).mockRejectedValue(
      new DomainError("CLASS_INVITE_ALREADY_ANSWERED", 409),
    );
    expect((await POST(req(), params)).status).toBe(409);
  });
});
