import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { getTrialLesson, pickTrialLessonId, type TrialCourseShape } from "./course-trial";

beforeEach(resetPrismaMock);

const NOW = new Date("2026-11-11T00:00:00Z");
const DAY_MS = 86_400_000;
const FUTURE = new Date(NOW.getTime() + DAY_MS);
const PAST = new Date(NOW.getTime() - DAY_MS);

type LockOpts = {
  passwordHash?: string | null;
  availableFrom?: Date | null;
  availableUntil?: Date | null;
};

type ModuleFixture = TrialCourseShape["modules"][number];
type SectionFixture = ModuleFixture["sections"][number];
type LessonFixture = ModuleFixture["lessons"][number];

function mod(
  id: string,
  sortOrder: number,
  opts: LockOpts & { sections?: SectionFixture[]; lessons?: LessonFixture[] } = {},
): ModuleFixture {
  return {
    id,
    sortOrder,
    passwordHash: opts.passwordHash ?? null,
    availableFrom: opts.availableFrom ?? null,
    availableUntil: opts.availableUntil ?? null,
    sections: opts.sections ?? [],
    lessons: opts.lessons ?? [],
  };
}

function sec(id: string, sortOrder: number, opts: LockOpts = {}): SectionFixture {
  return {
    id,
    sortOrder,
    passwordHash: opts.passwordHash ?? null,
    availableFrom: opts.availableFrom ?? null,
    availableUntil: opts.availableUntil ?? null,
  };
}

function les(
  id: string,
  sortOrder: number,
  sectionId: string | null = null,
  opts: LockOpts = {},
): LessonFixture {
  return {
    id,
    sortOrder,
    sectionId,
    passwordHash: opts.passwordHash ?? null,
    availableFrom: opts.availableFrom ?? null,
    availableUntil: opts.availableUntil ?? null,
  };
}

function course(
  visibility: TrialCourseShape["visibility"],
  modules: ModuleFixture[],
): TrialCourseShape {
  return { visibility, modules };
}

describe("pickTrialLessonId", () => {
  it("picks ungrouped lesson before section lessons in the first module", () => {
    const m = mod("m1", 0, {
      sections: [sec("s", 0)],
      lessons: [les("s-l1", 0, "s"), les("u-l1", 5)],
    });

    expect(pickTrialLessonId(course("PUBLIC", [m]), NOW)).toBe("u-l1");
  });

  it("orders modules, sections and lessons by sortOrder", () => {
    const m1 = mod("m1", 0, {
      sections: [sec("s-b", 1), sec("s-a", 0)],
      lessons: [les("a-l2", 1, "s-a"), les("b-l1", 0, "s-b"), les("a-l1", 0, "s-a")],
    });
    const m2 = mod("m2", 1, { lessons: [les("m2-l1", 0)] });

    expect(pickTrialLessonId(course("PUBLIC", [m2, m1]), NOW)).toBe("a-l1");
  });

  it("skips empty first module", () => {
    const m1 = mod("m1", 0);
    const m2 = mod("m2", 1, { lessons: [les("l2", 0)] });

    expect(pickTrialLessonId(course("PUBLIC", [m1, m2]), NOW)).toBe("l2");
  });

  const lockedFirstLessonCases: Array<[string, TrialCourseShape]> = [
    [
      "password on module",
      course("PUBLIC", [
        mod("m1", 0, { passwordHash: "hash", lessons: [les("l1", 0)] }),
        mod("m2", 1, { lessons: [les("l2", 0)] }),
      ]),
    ],
    [
      "password on section",
      course("PUBLIC", [
        mod("m1", 0, {
          sections: [sec("s-locked", 0, { passwordHash: "hash" }), sec("s-open", 1)],
          lessons: [les("s-l1", 0, "s-locked"), les("s-l2", 0, "s-open")],
        }),
      ]),
    ],
    [
      "password on lesson",
      course("PUBLIC", [
        mod("m1", 0, {
          lessons: [les("l1", 0, null, { passwordHash: "hash" }), les("l2", 1)],
        }),
      ]),
    ],
    [
      "availableFrom in the future on lesson",
      course("PUBLIC", [
        mod("m1", 0, {
          lessons: [les("l1", 0, null, { availableFrom: FUTURE }), les("l2", 1)],
        }),
      ]),
    ],
    [
      "availableUntil in the past on lesson",
      course("PUBLIC", [
        mod("m1", 0, {
          lessons: [les("l1", 0, null, { availableUntil: PAST }), les("l2", 1)],
        }),
      ]),
    ],
    [
      "availableFrom in the future on module",
      course("PUBLIC", [
        mod("m1", 0, { availableFrom: FUTURE, lessons: [les("l1", 0)] }),
        mod("m2", 1, { lessons: [les("l2", 0)] }),
      ]),
    ],
  ];

  it.each(lockedFirstLessonCases)("returns null when first lesson is locked", (_label, c) => {
    expect(pickTrialLessonId(c, NOW)).toBeNull();
  });

  it("returns the first lesson when its schedule window is open", () => {
    const m = mod("m1", 0, {
      lessons: [les("l1", 0, null, { availableFrom: PAST, availableUntil: FUTURE }), les("l2", 1)],
    });

    expect(pickTrialLessonId(course("PUBLIC", [m]), NOW)).toBe("l1");
  });

  const visibilityCases: Array<[string, TrialCourseShape]> = [
    ["PRIVATE", course("PRIVATE", [mod("m", 0, { lessons: [les("l", 0)] })])],
    ["DRAFT", course("DRAFT", [mod("m", 0, { lessons: [les("l", 0)] })])],
    ["no lessons", course("PUBLIC", [mod("m", 0)])],
  ];

  it.each(visibilityCases)(
    "returns null for PRIVATE, DRAFT, and a course with no lessons",
    (_label, c) => {
      expect(pickTrialLessonId(c, NOW)).toBeNull();
    },
  );
});

describe("getTrialLesson", () => {
  it("getTrialLesson resolves by slug and by id", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      id: "c1",
      slug: "s1",
      visibility: "PUBLIC",
      modules: [mod("m1", 0, { lessons: [les("l1", 0)] })],
    });

    const bySlug = await getTrialLesson({ slug: "s1" }, NOW);
    const byId = await getTrialLesson({ id: "c1" }, NOW);

    expect(bySlug).toEqual({ courseId: "c1", slug: "s1", lessonId: "l1" });
    expect(byId).toEqual({ courseId: "c1", slug: "s1", lessonId: "l1" });
    expect(prismaMock.course.findUnique.mock.calls[0][0].where).toEqual({ slug: "s1" });
    expect(prismaMock.course.findUnique.mock.calls[1][0].where).toEqual({ id: "c1" });
  });

  it("getTrialLesson returns null when the course does not exist", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);

    await expect(getTrialLesson({ id: "missing" }, NOW)).resolves.toBeNull();
  });

  it("getTrialLesson returns null when the first lesson is locked", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      id: "c1",
      slug: "s1",
      visibility: "PUBLIC",
      modules: [
        mod("m1", 0, {
          lessons: [les("l1", 0, null, { passwordHash: "hash" }), les("l2", 1)],
        }),
      ],
    });

    await expect(getTrialLesson({ id: "c1" }, NOW)).resolves.toBeNull();
  });

  it("getTrialLesson works when now is omitted (production path wrapped by cache)", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      id: "c1",
      slug: "s1",
      visibility: "PUBLIC",
      modules: [mod("m1", 0, { lessons: [les("l1", 0)] })],
    });

    const res = await getTrialLesson({ slug: "s1" });
    expect(res).toEqual({ courseId: "c1", slug: "s1", lessonId: "l1" });
  });
});
