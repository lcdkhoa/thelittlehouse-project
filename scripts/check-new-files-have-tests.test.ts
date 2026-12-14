import { describe, it, expect } from "vitest";
import { needsTest, testPathFor, findUntested } from "./check-new-files-have-tests";

describe("needsTest", () => {
  it.each([
    "src/lib/quiz-grade-core.ts",
    "src/utils/course-progress.ts",
    "src/app/api/courses/route.ts",
    "src/components/ModernButton/index.tsx",
  ])("requires a test for %s", (p) => {
    expect(needsTest(p)).toBe(true);
  });

  it.each([
    "src/lib/types.d.ts",
    "src/app/courses/page.tsx",
    "src/app/courses/layout.tsx",
    "src/i18n/messages/vi.ts",
    "src/styles/color.ts",
    "src/lib/quiz-grade-core.test.ts",
    "src/components/X/X.stories.tsx",
    "docs/foo.md",
    "prisma/seed.ts",
  ])("exempts %s", (p) => {
    expect(needsTest(p)).toBe(false);
  });
});

describe("testPathFor", () => {
  it("maps a .ts source to its sibling .test.ts", () => {
    expect(testPathFor("src/lib/foo.ts")).toBe("src/lib/foo.test.ts");
  });

  it("maps a .tsx source to its sibling .test.tsx", () => {
    expect(testPathFor("src/components/Foo/index.tsx")).toBe("src/components/Foo/index.test.tsx");
  });
});

describe("findUntested", () => {
  it("flags a new source file with no test", () => {
    expect(findUntested(["src/lib/foo.ts"], new Set())).toEqual(["src/lib/foo.ts"]);
  });

  it("passes a new source file that ships its test", () => {
    expect(findUntested(["src/lib/foo.ts"], new Set(["src/lib/foo.test.ts"]))).toEqual([]);
  });

  it("ignores exempt files even with no test", () => {
    expect(findUntested(["src/app/courses/page.tsx"], new Set())).toEqual([]);
  });
});
