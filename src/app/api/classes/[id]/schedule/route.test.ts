import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, requirePermission: vi.fn() };
});
vi.mock("@/lib/class-route-guard", () => ({ resolveClassCourse: vi.fn() }));
vi.mock("@/lib/class-schedule-write", () => ({ getClassScheduleTree: vi.fn() }));

import { AuthError, requirePermission } from "@/lib/auth";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { getClassScheduleTree } from "@/lib/class-schedule-write";
import { DomainError } from "@/lib/domain-error";
import { GET } from "./route";

const params = { params: Promise.resolve({ id: "clsA" }) };
const req = () => new Request("http://x/api/classes/clsA/schedule") as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveClassCourse).mockResolvedValue({ courseId: "c1" });
  vi.mocked(requirePermission).mockResolvedValue({
    user: { id: "t1", role: "teacher", email: "t@x.com" },
  } as never);
  vi.mocked(getClassScheduleTree).mockResolvedValue({ modules: [] } as never);
});

describe("GET /api/classes/[id]/schedule — 4 vai (D-213)", () => {
  it.each([
    ["CHỦ KHOÁ", { id: "t1", role: "teacher" }],
    ["TRỢ GIẢNG", { id: "co1", role: "teacher" }],
    ["ADMIN", { id: "a1", role: "admin" }],
  ])("%s ⇒ 200", async (_label, user) => {
    vi.mocked(requirePermission).mockResolvedValue({ user } as never);
    const res = await GET(req(), params);
    expect(res.status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith(expect.anything(), "update", "class", {
      courseId: "c1",
    });
    expect(getClassScheduleTree).toHaveBeenCalledWith("clsA");
  });

  it("HỌC SINH ⇒ 403", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new AuthError(403, "nope"));
    const res = await GET(req(), params);
    expect(res.status).toBe(403);
    expect(getClassScheduleTree).not.toHaveBeenCalled();
  });

  it("S4: lớp không thuộc khoá ⇒ 404, không đọc cây", async () => {
    vi.mocked(resolveClassCourse).mockRejectedValue(new DomainError("CLASS_NOT_FOUND", 404));
    const res = await GET(req(), params);
    expect(res.status).toBe(404);
    expect(getClassScheduleTree).not.toHaveBeenCalled();
  });
});
