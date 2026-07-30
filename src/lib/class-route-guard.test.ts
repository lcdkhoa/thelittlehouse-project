import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { DomainError } from "@/lib/domain-error";
import { resolveClassCourse } from "./class-route-guard";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("resolveClassCourse (S4)", () => {
  it("lớp tồn tại ⇒ trả courseId", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ courseId: "c1" });
    expect(await resolveClassCourse("cls1")).toEqual({ courseId: "c1" });
    expect(prismaMock.class.findUnique).toHaveBeenCalledWith({
      where: { id: "cls1" },
      select: { courseId: true },
    });
  });

  it("lớp không tồn tại ⇒ DomainError 404", async () => {
    prismaMock.class.findUnique.mockResolvedValue(null);
    const err = await resolveClassCourse("nope").catch((e) => e);
    expect(err).toBeInstanceOf(DomainError);
    expect(err.status).toBe(404);
    expect(err.message).toBe("CLASS_NOT_FOUND");
  });
});
