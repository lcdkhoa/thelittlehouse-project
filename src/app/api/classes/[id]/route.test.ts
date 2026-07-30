import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, requirePermission: vi.fn() };
});
vi.mock("@/lib/class-lifecycle", () => ({
  updateClass: vi.fn(),
  endClass: vi.fn(),
  deleteClass: vi.fn(),
}));
vi.mock("@/lib/class-route-guard", () => ({ resolveClassCourse: vi.fn() }));

import { AuthError, requirePermission } from "@/lib/auth";
import { deleteClass, endClass, updateClass } from "@/lib/class-lifecycle";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { DomainError } from "@/lib/domain-error";
import { DELETE, PATCH } from "./route";

const params = { params: Promise.resolve({ id: "cls1" }) };
const req = (body?: unknown) =>
  new Request("http://x/api/classes/cls1", {
    method: body !== undefined ? "PATCH" : "DELETE",
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  }) as never;

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(updateClass).mockReset();
  vi.mocked(endClass).mockReset();
  vi.mocked(deleteClass).mockReset();
  vi.mocked(resolveClassCourse).mockResolvedValue({ courseId: "c1" });
  vi.mocked(requirePermission).mockResolvedValue({
    user: { id: "t1", role: "teacher", email: "t@x.com" },
  } as never);
});

describe("PATCH /api/classes/[id] — 4 vai (D-213)", () => {
  it("CHỦ KHÓA sửa được lớp", async () => {
    vi.mocked(updateClass).mockResolvedValue(undefined);
    const res = await PATCH(req({ title: "Mới" }), params);
    expect(res.status).toBe(200);
    expect(updateClass).toHaveBeenCalledWith("cls1", expect.objectContaining({ title: "Mới" }));
    expect(requirePermission).toHaveBeenCalledWith(expect.anything(), "update", "class", {
      courseId: "c1",
    });
  });

  it("TRỢ GIẢNG ACCEPTED sửa được (authorize theo courseId đã giải — S4)", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "co1", role: "teacher", email: "co@x.com" },
    } as never);
    vi.mocked(updateClass).mockResolvedValue(undefined);
    expect((await PATCH(req({ note: "n" }), params)).status).toBe(200);
  });

  it("ADMIN sửa được", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "a1", role: "admin", email: "a@x.com" },
    } as never);
    vi.mocked(updateClass).mockResolvedValue(undefined);
    expect((await PATCH(req({ title: "A" }), params)).status).toBe(200);
  });

  it("HỌC VIÊN ⇒ 403", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new AuthError(403, "nope"));
    expect((await PATCH(req({ title: "X" }), params)).status).toBe(403);
  });

  it("kết thúc lớp với mode mặc định review khi chỉ gửi status", async () => {
    vi.mocked(endClass).mockResolvedValue({ released: 3 });
    const res = await PATCH(req({ status: "ENDED" }), params);
    expect(res.status).toBe(200);
    expect(endClass).toHaveBeenCalledWith("cls1", "review");
    expect((await res.json()).data.released).toBe(3);
  });

  it("kết thúc lớp mode=remove", async () => {
    vi.mocked(endClass).mockResolvedValue({ released: 2 });
    await PATCH(req({ status: "ENDED", mode: "remove" }), params);
    expect(endClass).toHaveBeenCalledWith("cls1", "remove");
  });

  it("lớp OPEN ⇒ 403 CLASS_OPEN_IMMUTABLE", async () => {
    vi.mocked(updateClass).mockRejectedValue(new DomainError("CLASS_OPEN_IMMUTABLE", 403));
    expect((await PATCH(req({ title: "X" }), params)).status).toBe(403);
  });

  it("lớp ENDED kết thúc lại ⇒ 409", async () => {
    vi.mocked(endClass).mockRejectedValue(new DomainError("CLASS_ALREADY_ENDED", 409));
    expect((await PATCH(req({ status: "ENDED" }), params)).status).toBe(409);
  });

  it("classId không tồn tại ⇒ 404 (S4)", async () => {
    vi.mocked(resolveClassCourse).mockRejectedValue(new DomainError("CLASS_NOT_FOUND", 404));
    expect((await PATCH(req({ title: "X" }), params)).status).toBe(404);
    expect(requirePermission).not.toHaveBeenCalled();
  });

  it("F5: body JSON hỏng ⇒ 400 (không 500)", async () => {
    const bad = new Request("http://x/api/classes/cls1", {
      method: "PATCH",
      body: "{bad",
      headers: { "Content-Type": "application/json" },
    }) as never;
    expect((await PATCH(bad, params)).status).toBe(400);
  });

  it("F6: trộn status với field sửa thông tin ⇒ 400, không endClass", async () => {
    vi.mocked(endClass).mockReset();
    vi.mocked(updateClass).mockReset();
    const res = await PATCH(req({ title: "X", status: "ENDED" }), params);
    expect(res.status).toBe(400);
    expect(endClass).not.toHaveBeenCalled();
    expect(updateClass).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/classes/[id] — 4 vai (D-213)", () => {
  it("CHỦ KHÓA xoá được lớp trống", async () => {
    vi.mocked(deleteClass).mockResolvedValue(undefined);
    const res = await DELETE(req(), params);
    expect(res.status).toBe(200);
    expect(deleteClass).toHaveBeenCalledWith("cls1");
    expect(requirePermission).toHaveBeenCalledWith(expect.anything(), "delete", "class", {
      courseId: "c1",
    });
  });

  it("TRỢ GIẢNG ACCEPTED xoá được", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "co1", role: "teacher", email: "co@x.com" },
    } as never);
    vi.mocked(deleteClass).mockResolvedValue(undefined);
    expect((await DELETE(req(), params)).status).toBe(200);
  });

  it("ADMIN xoá được", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "a1", role: "admin", email: "a@x.com" },
    } as never);
    vi.mocked(deleteClass).mockResolvedValue(undefined);
    expect((await DELETE(req(), params)).status).toBe(200);
  });

  it("HỌC VIÊN ⇒ 403", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new AuthError(403, "nope"));
    expect((await DELETE(req(), params)).status).toBe(403);
  });

  it("lớp có lịch sử ⇒ 409 CLASS_HAS_HISTORY", async () => {
    vi.mocked(deleteClass).mockRejectedValue(new DomainError("CLASS_HAS_HISTORY", 409));
    expect((await DELETE(req(), params)).status).toBe(409);
  });

  it("lớp OPEN ⇒ 403", async () => {
    vi.mocked(deleteClass).mockRejectedValue(new DomainError("CLASS_OPEN_IMMUTABLE", 403));
    expect((await DELETE(req(), params)).status).toBe(403);
  });
});
