import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { countUsage, findUsage } from "./media-usage";

beforeEach(resetPrismaMock);

describe("countUsage", () => {
  it("counts a video by matching lessons on bunnyVideoId", async () => {
    prismaMock.lesson.groupBy.mockResolvedValue([{ bunnyVideoId: "g", _count: { _all: 3 } }]);
    const map = await countUsage([{ id: "m1", kind: "VIDEO", bunnyVideoId: "g", url: null }]);
    expect(map.get("m1")).toBe(3);
  });

  it("reports zero for a video no lesson references", async () => {
    prismaMock.lesson.groupBy.mockResolvedValue([]);
    const map = await countUsage([{ id: "m1", kind: "VIDEO", bunnyVideoId: "g", url: null }]);
    expect(map.get("m1")).toBe(0);
  });

  it("sums an audio across lesson + question + bank references", async () => {
    prismaMock.lesson.groupBy.mockResolvedValue([{ audioUrl: "u", _count: { _all: 1 } }]);
    prismaMock.question.groupBy.mockResolvedValue([{ mediaUrl: "u", _count: { _all: 2 } }]);
    prismaMock.questionOption.groupBy.mockResolvedValue([]);
    prismaMock.bankQuestion.groupBy.mockResolvedValue([]);
    prismaMock.bankQuestionOption.groupBy.mockResolvedValue([]);
    const map = await countUsage([{ id: "a1", kind: "AUDIO", bunnyVideoId: null, url: "u" }]);
    expect(map.get("a1")).toBe(3);
  });

  it("never reports a count for an image (usage is unknown, spec §6)", async () => {
    const map = await countUsage([{ id: "i1", kind: "IMAGE", bunnyVideoId: null, url: "u" }]);
    expect(map.has("i1")).toBe(false);
  });
});

describe("findUsage", () => {
  it("lists the lessons a video is used in", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "l1", title: "Lesson 1", module: { course: { id: "c1", slug: "s1" } } },
    ]);
    const refs = await findUsage({ id: "m1", kind: "VIDEO", bunnyVideoId: "g", url: null });
    expect(refs).toEqual([
      {
        kind: "lesson",
        lessonId: "l1",
        lessonTitle: "Lesson 1",
        courseId: "c1",
        courseSlug: "s1",
        label: "Lesson 1",
      },
    ]);
  });

  it("returns nothing for an image", async () => {
    const refs = await findUsage({ id: "i1", kind: "IMAGE", bunnyVideoId: null, url: "u" });
    expect(refs).toEqual([]);
  });
});
