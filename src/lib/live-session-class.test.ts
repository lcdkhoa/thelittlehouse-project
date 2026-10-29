import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { resolveSessionClassId } from "./live-session-class";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("resolveSessionClassId", () => {
  it("null ⇒ buổi của cả khoá, không truy vấn", async () => {
    expect(await resolveSessionClassId("c1", null)).toBeNull();
    expect(prismaMock.class.findUnique).not.toHaveBeenCalled();
  });

  it("lớp MANAGED ACTIVE của đúng khoá ⇒ trả lại id", async () => {
    prismaMock.class.findUnique.mockResolvedValue({
      courseId: "c1",
      kind: "MANAGED",
      status: "ACTIVE",
    });
    expect(await resolveSessionClassId("c1", "clsA")).toBe("clsA");
  });

  it("S4: lớp của khoá KHÁC ⇒ 404 CLASS_NOT_FOUND", async () => {
    prismaMock.class.findUnique.mockResolvedValue({
      courseId: "c2",
      kind: "MANAGED",
      status: "ACTIVE",
    });
    const err = await resolveSessionClassId("c1", "clsX").catch((e) => e);
    expect(err).toMatchObject({ status: 404, message: "CLASS_NOT_FOUND" });
  });

  it("lớp không tồn tại ⇒ 404", async () => {
    prismaMock.class.findUnique.mockResolvedValue(null);
    expect((await resolveSessionClassId("c1", "nope").catch((e) => e)).status).toBe(404);
  });

  it("lớp OPEN ⇒ 403", async () => {
    prismaMock.class.findUnique.mockResolvedValue({
      courseId: "c1",
      kind: "OPEN",
      status: "ACTIVE",
    });
    expect((await resolveSessionClassId("c1", "cls-open").catch((e) => e)).status).toBe(403);
  });

  it("lớp ENDED ⇒ 409", async () => {
    prismaMock.class.findUnique.mockResolvedValue({
      courseId: "c1",
      kind: "MANAGED",
      status: "ENDED",
    });
    expect((await resolveSessionClassId("c1", "clsOld").catch((e) => e)).status).toBe(409);
  });
});
