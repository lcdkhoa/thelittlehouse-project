import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { assertSectionInModule } from "./section-belongs";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("assertSectionInModule", () => {
  it("null sectionId passes without a query", async () => {
    await assertSectionInModule(null, "m1");
    expect(prismaMock.section.findUnique).not.toHaveBeenCalled();
  });

  it("undefined sectionId passes without a query", async () => {
    await assertSectionInModule(undefined, "m1");
    expect(prismaMock.section.findUnique).not.toHaveBeenCalled();
  });

  it("section of the same module passes", async () => {
    prismaMock.section.findUnique.mockResolvedValue({ moduleId: "m1" });
    await assertSectionInModule("s1", "m1");
    expect(prismaMock.section.findUnique).toHaveBeenCalledWith({
      where: { id: "s1" },
      select: { moduleId: true },
    });
  });

  it("section of another module throws sectionNotInModule with field sectionId and status 400", async () => {
    prismaMock.section.findUnique.mockResolvedValue({ moduleId: "m2" });
    await expect(assertSectionInModule("s1", "m1")).rejects.toMatchObject({
      message: "errors.field.sectionNotInModule",
      status: 400,
      field: "sectionId",
    });
  });

  it("missing section throws sectionNotInModule", async () => {
    prismaMock.section.findUnique.mockResolvedValue(null);
    await expect(assertSectionInModule("missing", "m1")).rejects.toMatchObject({
      message: "errors.field.sectionNotInModule",
      status: 400,
      field: "sectionId",
    });
  });
});
