import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, requirePermission: vi.fn(), requireAuth: vi.fn() };
});
vi.mock("@/lib/class-lifecycle", () => ({ createManagedClass: vi.fn() }));
vi.mock("@/lib/class-roster", () => ({ listClasses: vi.fn() }));

import { AuthError, requirePermission } from "@/lib/auth";
import { createManagedClass } from "@/lib/class-lifecycle";
import { listClasses } from "@/lib/class-roster";
import { GET, POST } from "./route";

const req = (body?: unknown) =>
  new Request("http://x/api/courses/c1/classes", {
    method: body ? "POST" : "GET",
    ...(body ? { body: JSON.stringify(body) } : {}),
  }) as never;
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(requirePermission).mockResolvedValue({ user: { id: "t1", role: "teacher" } } as never);
  prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "t1" });
});

describe("POST /api/courses/[id]/classes — 4 vai (D-213)", () => {
  it("CHỦ KHÓA tạo được lớp", async () => {
    vi.mocked(createManagedClass).mockResolvedValue({ id: "cls1" });
    const res = await POST(req({ title: "Lớp sáng" }), params);
    expect(res.status).toBe(201);
    expect((await res.json()).data.id).toBe("cls1");
  });

  it("TRỢ GIẢNG ACCEPTED tạo được lớp (requirePermission dùng courseId, team-aware)", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "co1", role: "teacher" },
    } as never);
    vi.mocked(createManagedClass).mockResolvedValue({ id: "cls2" });
    const res = await POST(req({ title: "Lớp chiều" }), params);
    expect(res.status).toBe(201);
    expect(requirePermission).toHaveBeenCalledWith(expect.anything(), "create", "class", {
      courseId: "c1",
    });
  });

  it("ADMIN tạo được lớp", async () => {
    vi.mocked(requirePermission).mockResolvedValue({ user: { id: "a1", role: "admin" } } as never);
    vi.mocked(createManagedClass).mockResolvedValue({ id: "cls3" });
    expect((await POST(req({ title: "X" }), params)).status).toBe(201);
  });

  it("HỌC VIÊN ⇒ 403", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new AuthError(403, "nope"));
    expect((await POST(req({ title: "X" }), params)).status).toBe(403);
  });

  it("khóa không tồn tại ⇒ 404 trước cả phép gác quyền", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);
    expect((await POST(req({ title: "X" }), params)).status).toBe(404);
  });

  it("title rỗng ⇒ 400 (zod)", async () => {
    expect((await POST(req({ title: "  " }), params)).status).toBe(400);
  });

  it("P3-1: tạo lớp thứ hai trên cùng khoá ⇒ 201 (không còn 409)", async () => {
    vi.mocked(createManagedClass).mockResolvedValue({ id: "cls-2" });
    const first = await POST(req({ title: "Lớp sáng" }), params);
    const second = await POST(req({ title: "Lớp chiều" }), params);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(createManagedClass).toHaveBeenCalledTimes(2);
  });
});

describe("GET /api/courses/[id]/classes", () => {
  it("trả danh sách lớp cho nhóm giảng dạy", async () => {
    vi.mocked(listClasses).mockResolvedValue([
      {
        id: "cls1",
        kind: "MANAGED",
        status: "ACTIVE",
        title: "A",
        note: null,
        anchor: "CLASS_START",
        startsAt: null,
        endsAt: null,
        seatCount: 3,
      },
    ]);
    const res = await GET(req(), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toHaveLength(1);
  });

  it("HỌC VIÊN ⇒ 403 (danh sách lớp là dữ liệu quản lý)", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new AuthError(403, "nope"));
    expect((await GET(req(), params)).status).toBe(403);
  });
});
