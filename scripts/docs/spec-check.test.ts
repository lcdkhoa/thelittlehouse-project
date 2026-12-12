import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkAll, checkSpecSource, loadCheckContext, type CheckContext } from "./spec-check";

function makeFakeContext(overrides: Partial<CheckContext> = {}): CheckContext {
  return {
    repoRoot: "/fake/repo",
    decisionIds: new Set(["D-287", "D-288", "D-482"]),
    endpoints: new Set(["GET /api/classes/{id}/members", "POST /api/classes/{id}/members"]),
    schemaModels: new Set(["Class", "ClassMembership"]),
    hasTopLevelSymbol: (filePath, symbol) =>
      filePath === "src/lib/class-roster.ts" && symbol === "listClasses",
    countMatchingTests: (filePath, segments) =>
      filePath === "src/lib/class-roster.test.ts" &&
      segments.length > 0 &&
      segments[segments.length - 1] === "khóa không có lớp nào"
        ? 1
        : 0,
    fileExists: (filePath) =>
      filePath === "src/lib/class-roster.ts" || filePath === "src/lib/class-roster.test.ts",
    ...overrides,
  };
}

const VALID_SPEC = `# F-001 Classes
Domain: Classes & rosters
Status: as-is (verified 2026-12-10)

## Summary
Courses have one OPEN class and zero or more MANAGED classes.

## Roles
| Role | Access |
| --- | --- |
| student | see S-001-1 |
| teacher-owner | see S-001-2 |
| co-teacher | not applicable — read-only |
| admin | see S-001-2 |

## Rules
- **BR-001-1:** Every course has one OPEN class.
  Evidence:
  - decision: D-287
  - code: src/lib/class-roster.ts#listClasses

## Scenarios

### S-001-1 Student views class
Role: student
Given a student enrolled in a course
When the student views the course classes
Then the class list is returned
Evidence:
- test: src/lib/class-roster.test.ts › khóa không có lớp nào

### S-001-2 Owner lists classes
Role: teacher-owner
Given a course owned by the teacher
When the teacher lists classes
Then all classes are returned
Evidence:
- code: src/lib/class-roster.ts#listClasses
- endpoint: GET /api/classes/{id}/members

## Endpoints
| Method & Path | Purpose |
| --- | --- |
| GET /api/classes/{id}/members | List class members |

## UI surfaces
None — API only.

## Data
- \`Class\`
- \`ClassMembership\`

## Open questions
None.
`;

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("spec-check", () => {
  it("valid spec passes", () => {
    const issues = checkSpecSource(
      "docs/product/features/F-001-classes.md",
      VALID_SPEC,
      makeFakeContext(),
    );
    expect(issues).toEqual([]);
  });

  it("missing section fails", () => {
    const requiredSections = [
      "# F-001",
      "## Summary",
      "## Roles",
      "## Rules",
      "## Scenarios",
      "## Endpoints",
      "## UI surfaces",
      "## Data",
      "## Open questions",
    ];

    for (const section of requiredSections) {
      const stripped = VALID_SPEC.replace(section, "## SomethingElse");
      const issues = checkSpecSource(
        "docs/product/features/F-001-classes.md",
        stripped,
        makeFakeContext(),
      );
      const expected = section === "# F-001" ? "# F-NNN" : section;
      expect(
        issues.some((i) => i.message.includes(expected)),
        `expected issue naming "${expected}"`,
      ).toBe(true);
    }

    const outOfOrder = VALID_SPEC.replace(/## Summary[\s\S]*?(?=## Roles)/, "").replace(
      "## Rules",
      "## Summary\nCourses have one OPEN class and zero or more MANAGED classes.\n\n## Rules",
    );
    const orderIssues = checkSpecSource(
      "docs/product/features/F-001-classes.md",
      outOfOrder,
      makeFakeContext(),
    );
    expect(orderIssues).toEqual([
      {
        file: "docs/product/features/F-001-classes.md",
        message: 'Section "## Roles" is out of order',
      },
    ]);
  });

  it("roles table needs all four roles", () => {
    const missingCoTeacher = VALID_SPEC.replace(
      "| co-teacher | not applicable — read-only |\n",
      "",
    );
    const issues = checkSpecSource(
      "docs/product/features/F-001-classes.md",
      missingCoTeacher,
      makeFakeContext(),
    );
    expect(issues.some((i) => i.message.includes("co-teacher"))).toBe(true);
  });

  it("scenario needs given-when-then", () => {
    const missingThen = VALID_SPEC.replace("Then the class list is returned\n", "");
    const issues = checkSpecSource(
      "docs/product/features/F-001-classes.md",
      missingThen,
      makeFakeContext(),
    );
    expect(issues.some((i) => i.message.includes("S-001-1") && i.message.includes("Then"))).toBe(
      true,
    );
  });

  it("scenario needs test or code evidence", () => {
    const onlyEndpoint = VALID_SPEC.replace(
      "- test: src/lib/class-roster.test.ts › khóa không có lớp nào",
      "- decision: D-287",
    );
    const issues = checkSpecSource(
      "docs/product/features/F-001-classes.md",
      onlyEndpoint,
      makeFakeContext(),
    );
    expect(issues.some((i) => i.message.includes("S-001-1") && i.message.includes("test:"))).toBe(
      true,
    );
  });

  it("unknown role fails", () => {
    const badRole = VALID_SPEC.replace("Role: student", "Role: guest");
    const issues = checkSpecSource(
      "docs/product/features/F-001-classes.md",
      badRole,
      makeFakeContext(),
    );
    expect(issues.some((i) => i.message.includes("guest"))).toBe(true);
  });

  it("test evidence must be a test title", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spec-check-test-"));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, "docs/api"), { recursive: true });
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "docs/changelogs.html"), "const DECISIONS = [];");
    fs.writeFileSync(
      path.join(dir, "docs/api/permission-matrix.json"),
      JSON.stringify({ handlers: [] }),
    );
    fs.writeFileSync(
      path.join(dir, "src/sample.test.ts"),
      `import { describe, expect, it } from "vitest";
// comment only title
describe("real suite", () => {
  it("actual test title", () => {
    expect(true, "expect message only").toBe(true);
  });
});
`,
    );

    const ctx = loadCheckContext(dir);
    expect(ctx.countMatchingTests("src/sample.test.ts", ["actual test title"])).toBe(1);
    expect(ctx.countMatchingTests("src/sample.test.ts", ["comment only title"])).toBe(0);
    expect(ctx.countMatchingTests("src/sample.test.ts", ["expect message only"])).toBe(0);
  });

  it("code evidence must be top-level", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spec-check-code-"));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, "docs/api"), { recursive: true });
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "docs/changelogs.html"), "const DECISIONS = [];");
    fs.writeFileSync(
      path.join(dir, "docs/api/permission-matrix.json"),
      JSON.stringify({ handlers: [] }),
    );
    fs.writeFileSync(
      path.join(dir, "src/sample.ts"),
      `export function topFn() {
  const localVar = 123;
  return localVar;
}
`,
    );

    const ctx = loadCheckContext(dir);
    expect(ctx.hasTopLevelSymbol("src/sample.ts", "topFn")).toBe(true);
    expect(ctx.hasTopLevelSymbol("src/sample.ts", "localVar")).toBe(false);
  });

  it("decision must exist", () => {
    const badDecision = VALID_SPEC.replace("decision: D-287", "decision: D-99999");
    const issues = checkSpecSource(
      "docs/product/features/F-001-classes.md",
      badDecision,
      makeFakeContext(),
    );
    expect(issues.some((i) => i.message.includes("D-99999"))).toBe(true);
  });

  it("endpoint must match matrix path", () => {
    const concreteEndpoint = VALID_SPEC.replace(
      "GET /api/classes/{id}/members",
      "GET /api/classes/abc/members",
    );
    const issues = checkSpecSource(
      "docs/product/features/F-001-classes.md",
      concreteEndpoint,
      makeFakeContext(),
    );
    expect(issues.some((i) => i.message.includes("{id}"))).toBe(true);
  });

  it("ids are unique", () => {
    const duplicateInFile = VALID_SPEC.replace("### S-001-2", "### S-001-1");
    const inFileIssues = checkSpecSource(
      "docs/product/features/F-001-classes.md",
      duplicateInFile,
      makeFakeContext(),
    );
    expect(
      inFileIssues.some((i) => i.message.includes("Duplicate") && i.message.includes("S-001-1")),
    ).toBe(true);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spec-check-uniq-"));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, "docs/api"), { recursive: true });
    fs.mkdirSync(path.join(dir, "docs/product/features"), { recursive: true });
    fs.mkdirSync(path.join(dir, "src/lib"), { recursive: true });
    fs.mkdirSync(path.join(dir, "prisma"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "prisma/schema.prisma"),
      "model Class {\n  id String @id\n}\nmodel ClassMembership {\n  id String @id\n}\n",
    );
    fs.writeFileSync(
      path.join(dir, "docs/changelogs.html"),
      'const DECISIONS = [{ id: "D-287" }];',
    );
    fs.writeFileSync(
      path.join(dir, "docs/api/permission-matrix.json"),
      JSON.stringify({
        handlers: [{ method: "GET", path: "/api/classes/{id}/members" }],
      }),
    );
    fs.writeFileSync(
      path.join(dir, "src/lib/class-roster.ts"),
      "export function listClasses() { return []; }\n",
    );
    fs.writeFileSync(
      path.join(dir, "src/lib/class-roster.test.ts"),
      'import { it } from "vitest"; it("khóa không có lớp nào", () => {});\n',
    );
    fs.writeFileSync(path.join(dir, "docs/product/features/F-001-a.md"), VALID_SPEC);
    fs.writeFileSync(path.join(dir, "docs/product/features/F-002-b.md"), VALID_SPEC);

    const crossFileIssues = checkAll(dir);
    expect(
      crossFileIssues.some((i) => i.message.includes("Duplicate") && i.message.includes("S-001-1")),
    ).toBe(true);
  });

  it("real-context smoke", () => {
    const ctx = loadCheckContext(process.cwd());
    expect(ctx.decisionIds.has("D-482")).toBe(true);
    expect(ctx.endpoints.has("GET /api/classes/{id}/schedule")).toBe(true);
    expect(ctx.schemaModels.has("Class")).toBe(true);
    expect(ctx.hasTopLevelSymbol("src/lib/class-roster.ts", "listClasses")).toBe(true);
    expect(ctx.countMatchingTests("src/lib/class-roster.test.ts", ["khóa không có lớp nào"])).toBe(
      1,
    );
  });

  it("E1: comma-separated role list passes when all listed roles reference scenario in Roles table", () => {
    const multiRoleSpec = VALID_SPEC.replace(
      "| teacher-owner | see S-001-2 |\n| co-teacher | not applicable — read-only |\n| admin | see S-001-2 |",
      "| teacher-owner | see S-001-2 |\n| co-teacher | see S-001-2 |\n| admin | see S-001-2 |",
    ).replace(
      "Role: teacher-owner\nGiven a course",
      "Role: teacher-owner, co-teacher, admin\nGiven a course",
    );
    const issues = checkSpecSource(
      "docs/product/features/F-001-classes.md",
      multiRoleSpec,
      makeFakeContext(),
    );
    expect(issues).toEqual([]);
  });

  it("E1: unknown role in comma-separated list fails", () => {
    const badList = VALID_SPEC.replace("Role: student", "Role: student, stranger");
    const issues = checkSpecSource(
      "docs/product/features/F-001-classes.md",
      badList,
      makeFakeContext(),
    );
    expect(issues.some((i) => i.message.includes("stranger"))).toBe(true);
  });

  it("E1: scenario role missing from Roles table fails", () => {
    const missingRef = VALID_SPEC.replace(
      "| admin | see S-001-2 |",
      "| admin | not applicable — none |",
    ).replace("Role: teacher-owner\nGiven a course", "Role: teacher-owner, admin\nGiven a course");
    const issues = checkSpecSource(
      "docs/product/features/F-001-classes.md",
      missingRef,
      makeFakeContext(),
    );
    expect(issues.some((i) => i.message.includes("admin") && i.message.includes("S-001-2"))).toBe(
      true,
    );
  });

  it("E2: ambiguous test fragment fails, disambiguated with describe passes, describe-only fails", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spec-check-e2-"));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, "docs/api"), { recursive: true });
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "docs/changelogs.html"), "const DECISIONS = [];");
    fs.writeFileSync(
      path.join(dir, "docs/api/permission-matrix.json"),
      JSON.stringify({ handlers: [] }),
    );
    fs.writeFileSync(
      path.join(dir, "src/dup.test.ts"),
      `import { describe, it } from "vitest";
describe("GET route", () => {
  it("returns 403", () => {});
});
describe("POST route", () => {
  it("returns 403", () => {});
});
`,
    );

    const ctx = loadCheckContext(dir);
    expect(ctx.countMatchingTests("src/dup.test.ts", ["returns 403"])).toBe(2);
    expect(ctx.countMatchingTests("src/dup.test.ts", ["POST route", "returns 403"])).toBe(1);
    expect(ctx.countMatchingTests("src/dup.test.ts", ["GET route"])).toBe(0);

    const ambiguousSpec = VALID_SPEC.replace(
      "test: src/lib/class-roster.test.ts › khóa không có lớp nào",
      "test: src/dup.test.ts › returns 403",
    );
    const ambIssues = checkSpecSource("F-001.md", ambiguousSpec, ctx);
    expect(
      ambIssues.some((i) => i.message.includes("matched 2 test(s) (expected exactly 1)")),
    ).toBe(true);

    const disambSpec = VALID_SPEC.replace(
      "test: src/lib/class-roster.test.ts › khóa không có lớp nào",
      "test: src/dup.test.ts › POST route › returns 403",
    );
    const disambIssues = checkSpecSource("F-001.md", disambSpec, ctx);
    expect(disambIssues.some((i) => i.message.includes("matched"))).toBe(false);

    const descOnlySpec = VALID_SPEC.replace(
      "test: src/lib/class-roster.test.ts › khóa không có lớp nào",
      "test: src/dup.test.ts › GET route",
    );
    const descIssues = checkSpecSource("F-001.md", descOnlySpec, ctx);
    expect(
      descIssues.some((i) => i.message.includes("matched 0 test(s) (expected exactly 1)")),
    ).toBe(true);
  });

  it("E3: rejects paths outside repo root", () => {
    const ctx = loadCheckContext(process.cwd());
    expect(ctx.fileExists("../package.json")).toBe(false);
    expect(ctx.fileExists(path.resolve(process.cwd(), "package.json"))).toBe(false);
    expect(
      ctx.hasTopLevelSymbol("../littlehouse-project/src/lib/class-roster.ts", "listClasses"),
    ).toBe(false);
    expect(
      ctx.countMatchingTests("../littlehouse-project/src/lib/class-roster.test.ts", [
        "khóa không có lớp nào",
      ]),
    ).toBe(0);
  });

  it("C1: ignores fenced code blocks when splitting sections and fails on zero scenarios", () => {
    const withFence = VALID_SPEC.replace(
      "### S-001-2",
      "```markdown\n## Endpoints\n```\n\n### S-001-2",
    );
    expect(checkSpecSource("F-001.md", withFence, makeFakeContext())).toEqual([]);

    const noScenarios = VALID_SPEC.replace(/### S-001-1[\s\S]*?(?=## Endpoints)/, "");
    const issues = checkSpecSource("F-001.md", noScenarios, makeFakeContext());
    expect(issues.some((i) => i.message.includes("scenario"))).toBe(true);
  });

  it("C2: every BR- rule needs at least one evidence line", () => {
    const ruleNoEvidence = VALID_SPEC.replace(
      "  Evidence:\n  - decision: D-287\n  - code: src/lib/class-roster.ts#listClasses\n",
      "",
    );
    const issues = checkSpecSource("F-001.md", ruleNoEvidence, makeFakeContext());
    expect(issues.some((i) => i.message.includes("BR-001-1"))).toBe(true);
  });

  it("C3: it.skip, test.skip, it.todo, test.todo, and describe.skip ancestors do not count", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spec-check-c3-"));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, "docs/api"), { recursive: true });
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "docs/changelogs.html"), "const DECISIONS = [];");
    fs.writeFileSync(
      path.join(dir, "docs/api/permission-matrix.json"),
      JSON.stringify({ handlers: [] }),
    );
    fs.writeFileSync(
      path.join(dir, "src/skip.test.ts"),
      `import { describe, it, test } from "vitest";
it.skip("skipped it", () => {});
test.skip("skipped test", () => {});
it.todo("todo it");
test.todo("todo test");
describe.skip("skipped suite", () => {
  it("inside skipped describe", () => {});
});
`,
    );
    const ctx = loadCheckContext(dir);
    expect(ctx.countMatchingTests("src/skip.test.ts", ["skipped it"])).toBe(0);
    expect(ctx.countMatchingTests("src/skip.test.ts", ["skipped test"])).toBe(0);
    expect(ctx.countMatchingTests("src/skip.test.ts", ["todo it"])).toBe(0);
    expect(ctx.countMatchingTests("src/skip.test.ts", ["todo test"])).toBe(0);
    expect(ctx.countMatchingTests("src/skip.test.ts", ["inside skipped describe"])).toBe(0);
  });

  it("C4: invalid bullet inside Evidence block fails", () => {
    const badBullet = VALID_SPEC.replace(
      "- code: src/lib/class-roster.ts#listClasses\n- endpoint: GET /api/classes/{id}/members",
      "- code: src/lib/class-roster.ts#listClasses\n- tset: typo line",
    );
    const issues = checkSpecSource("F-001.md", badBullet, makeFakeContext());
    expect(issues.some((i) => i.message.includes("tset:"))).toBe(true);
  });

  it("C5: METHOD /api/... in prose outside Endpoints table must exist in matrix", () => {
    const badProseEp = VALID_SPEC.replace(
      "Courses have one OPEN class",
      "Courses call DELETE /api/classes/bad-prose-route",
    );
    const issues = checkSpecSource("F-001.md", badProseEp, makeFakeContext());
    expect(issues.some((i) => i.message.includes("DELETE /api/classes/bad-prose-route"))).toBe(
      true,
    );
  });

  it("C6: ## Data names must exist in prisma/schema.prisma", () => {
    const badModel = VALID_SPEC.replace("- `ClassMembership`", "- `NonExistentModel`");
    const issues = checkSpecSource("F-001.md", badModel, makeFakeContext());
    expect(issues.some((i) => i.message.includes("NonExistentModel"))).toBe(true);
  });

  it("C7: path case must match on disk exactly", () => {
    const ctx = loadCheckContext(process.cwd());
    expect(ctx.fileExists("src/lib/class-roster.ts")).toBe(true);
    expect(ctx.fileExists("src/lib/Class-Roster.ts")).toBe(false);
  });

  it("CRLF input and GLOSSARY.md Source lines", () => {
    const crlf = VALID_SPEC.replace(/\n/g, "\r\n");
    expect(checkSpecSource("F-001.md", crlf, makeFakeContext())).toEqual([]);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spec-check-glossary-"));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, "docs/api"), { recursive: true });
    fs.mkdirSync(path.join(dir, "docs/product/features"), { recursive: true });
    fs.mkdirSync(path.join(dir, "prisma"), { recursive: true });
    fs.writeFileSync(path.join(dir, "prisma/schema.prisma"), "");
    fs.writeFileSync(path.join(dir, "docs/changelogs.html"), "const DECISIONS = [];");
    fs.writeFileSync(
      path.join(dir, "docs/api/permission-matrix.json"),
      JSON.stringify({ handlers: [] }),
    );
    fs.writeFileSync(
      path.join(dir, "GLOSSARY.md"),
      "### BadTerm\nDefinition.\n\nSource:\n- decision: D-99999\n",
    );
    const issues = checkAll(dir);
    expect(issues.some((i) => i.file === "GLOSSARY.md" && i.message.includes("D-99999"))).toBe(
      true,
    );
  });

  it("T1: bogus code line after fenced ## Endpoints inside ## Scenarios is reported", () => {
    const fencedWithBogus = VALID_SPEC.replace(
      "### S-001-2",
      "```markdown\n## Endpoints\n```\n\n### S-001-2",
    ).replace(
      "- code: src/lib/class-roster.ts#listClasses\n- endpoint: GET /api/classes/{id}/members",
      "- code: src/lib/class-roster.ts#doesNotExist\n- endpoint: GET /api/classes/{id}/members",
    );
    const issues = checkSpecSource("F-001.md", fencedWithBogus, makeFakeContext());
    expect(
      issues.some((i) => i.message.includes('Top-level symbol "doesNotExist" not found')),
    ).toBe(true);
  });

  it("T2: bogus code lines in ## UI surfaces and ## Open questions are reported", () => {
    const uiAndOqBogus = VALID_SPEC.replace(
      "## UI surfaces\nNone — API only.",
      "## UI surfaces\n- **student:** Views UI.\n  Evidence:\n  - code: src/lib/class-roster.ts#missingUiSymbol",
    ).replace(
      "## Open questions\nNone.",
      "## Open questions\n- **OQ-001-1:** Gap.\n  Evidence:\n  - code: src/lib/class-roster.ts#missingOqSymbol",
    );
    const issues = checkSpecSource("F-001.md", uiAndOqBogus, makeFakeContext());
    expect(issues.some((i) => i.message.includes("missingUiSymbol"))).toBe(true);
    expect(issues.some((i) => i.message.includes("missingOqSymbol"))).toBe(true);
  });

  it("T3: ## UI surfaces requires at least one evidence line or 'None — API only.'", () => {
    const proseOnlyUi = VALID_SPEC.replace(
      "## UI surfaces\nNone — API only.",
      "## UI surfaces\n- **student:** Views a page.",
    );
    const issues = checkSpecSource("F-001.md", proseOnlyUi, makeFakeContext());
    expect(issues.some((i) => i.message.includes("## UI surfaces"))).toBe(true);

    const withUiEvidence = VALID_SPEC.replace(
      "## UI surfaces\nNone — API only.",
      "## UI surfaces\n- **student:** Views UI.\n  Evidence:\n  - code: src/lib/class-roster.ts#listClasses",
    );
    expect(checkSpecSource("F-001.md", withUiEvidence, makeFakeContext())).toEqual([]);
  });

  it("T4: nested Evidence indent exit and - test: skip in prose-endpoint scan", () => {
    const nestedOq = VALID_SPEC.replace(
      "## Open questions\nNone.",
      `## Open questions
- **OQ-001-1:** First.
  Evidence:
  - code: src/lib/class-roster.ts#listClasses
- **OQ-001-2:** Second.
  Evidence:
  - code: src/lib/class-roster.ts#listClasses`,
    );
    expect(checkSpecSource("F-001.md", nestedOq, makeFakeContext())).toEqual([]);

    const ctxWithBracketTest = makeFakeContext({
      fileExists: (p) =>
        p === "src/lib/class-roster.ts" || p === "src/app/api/classes/[id]/route.test.ts",
      countMatchingTests: (p, segs) =>
        p === "src/app/api/classes/[id]/route.test.ts" &&
        segs[0] === "PATCH /api/classes/[id]" &&
        segs[1] === "HỌC VIÊN ⇒ 403"
          ? 1
          : 0,
    });
    const withBracketTest = VALID_SPEC.replace(
      "- test: src/lib/class-roster.test.ts › khóa không có lớp nào",
      "- test: src/app/api/classes/[id]/route.test.ts › PATCH /api/classes/[id] › HỌC VIÊN ⇒ 403",
    );
    expect(checkSpecSource("F-001.md", withBracketTest, ctxWithBracketTest)).toEqual([]);
  });

  it("T5: prose PATCH /api/bogus is reported; bogus endpoint in ## Endpoints table is not double-reported", () => {
    const prosePatch = VALID_SPEC.replace(
      "Courses have one OPEN class",
      "Courses call PATCH /api/bogus",
    );
    const proseIssues = checkSpecSource("F-001.md", prosePatch, makeFakeContext());
    expect(proseIssues.some((i) => i.message.includes("PATCH /api/bogus"))).toBe(true);

    const tableBogus = VALID_SPEC.replace(
      "| GET /api/classes/{id}/members | List class members |",
      "| GET /api/bogus-table | Bogus |",
    );
    const tableIssues = checkSpecSource("F-001.md", tableBogus, makeFakeContext());
    const matching = tableIssues.filter((i) => i.message.includes("GET /api/bogus-table"));
    expect(matching).toHaveLength(1);
  });

  it("T6: ## Data accepts Prisma enum and rejects unknown name", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spec-check-t6-"));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, "docs/api"), { recursive: true });
    fs.mkdirSync(path.join(dir, "prisma"), { recursive: true });
    fs.mkdirSync(path.join(dir, "src/lib"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "prisma/schema.prisma"),
      "model Class {\n  id String @id\n}\nenum ClassStatus {\n  ACTIVE\n  ENDED\n}\n",
    );
    fs.writeFileSync(
      path.join(dir, "docs/changelogs.html"),
      'const DECISIONS = [{ id: "D-287" }];',
    );
    fs.writeFileSync(
      path.join(dir, "docs/api/permission-matrix.json"),
      JSON.stringify({ handlers: [{ method: "GET", path: "/api/classes/{id}/members" }] }),
    );
    fs.writeFileSync(
      path.join(dir, "src/lib/class-roster.ts"),
      "export function listClasses() { return []; }\n",
    );
    fs.writeFileSync(
      path.join(dir, "src/lib/class-roster.test.ts"),
      'import { it } from "vitest"; it("khóa không có lớp nào", () => {});\n',
    );
    const ctx = loadCheckContext(dir);

    const withEnum = VALID_SPEC.replace("- `ClassMembership`", "- `ClassStatus`");
    expect(checkSpecSource("F-001.md", withEnum, ctx)).toEqual([]);

    const withBogus = VALID_SPEC.replace("- `ClassMembership`", "- `BogusEnum`");
    const bogusIssues = checkSpecSource("F-001.md", withBogus, ctx);
    expect(bogusIssues.some((i) => i.message.includes("BogusEnum"))).toBe(true);
  });

  describe("scenario headings outside ## Scenarios", () => {
    it("1. rejects scenario block placed inside ## Rules", () => {
      const inRules = VALID_SPEC.replace(
        "  - code: src/lib/class-roster.ts#listClasses\n",
        `  - code: src/lib/class-roster.ts#listClasses

### S-001-9 Stray scenario in rules
Role: student
Given a student
When something happens
Then something is returned
Evidence:
- code: src/lib/class-roster.ts#listClasses
`,
      );
      const issues = checkSpecSource("F-001.md", inRules, makeFakeContext());
      expect(issues).toContainEqual({
        file: "F-001.md",
        message: 'Scenario heading "S-001-9" found outside "## Scenarios" (in "## Rules")',
      });
    });

    it("rejects a scenario pasted inside ## Rules even when its ID also exists in ## Scenarios (no Duplicate ID is raised; only this check catches it)", () => {
      const dupInRules = VALID_SPEC.replace(
        "  - code: src/lib/class-roster.ts#listClasses\n",
        `  - code: src/lib/class-roster.ts#listClasses

### S-001-2 Owner lists classes
Role: teacher-owner
Given a course owned by the teacher
When the teacher lists classes
Then all classes are returned
Evidence:
- code: src/lib/class-roster.ts#listClasses
`,
      );
      const issues = checkSpecSource("F-001.md", dupInRules, makeFakeContext());
      expect(
        issues.some(
          (i) =>
            i.message.includes("S-001-2") &&
            i.message.includes("outside") &&
            i.message.includes("## Rules"),
        ),
      ).toBe(true);
    });

    it("3. ignores ### S-001-9 inside a fenced code block in ## Summary", () => {
      const fencedInSummary = VALID_SPEC.replace(
        "Courses have one OPEN class and zero or more MANAGED classes.",
        "Courses have one OPEN class and zero or more MANAGED classes.\n\n```markdown\n### S-001-9 Example heading\n```",
      );
      expect(checkSpecSource("F-001.md", fencedInSummary, makeFakeContext())).toEqual([]);
    });

    it("4. rejects ### S-001-9 under ## Open questions", () => {
      const inOpenQuestions = VALID_SPEC.replace(
        "## Open questions\nNone.",
        "## Open questions\n### S-001-9 Stray scenario in open questions\n",
      );
      const issues = checkSpecSource("F-001.md", inOpenQuestions, makeFakeContext());
      expect(
        issues.some(
          (i) => i.message.includes("S-001-9") && i.message.includes("## Open questions"),
        ),
      ).toBe(true);
    });

    it("5. rejects ### S-001-9 placed before any section", () => {
      const beforeAny = VALID_SPEC.replace("\n## Summary", "\n### S-001-9 Early\n\n## Summary");
      const issues = checkSpecSource("F-001.md", beforeAny, makeFakeContext());
      expect(
        issues.some(
          (i) => i.message.includes("S-001-9") && i.message.includes("before any section"),
        ),
      ).toBe(true);
    });

    it("handles indented ## Scenarios consistently without misleading outside-section issues", () => {
      const indentedScenarios = VALID_SPEC.replace("## Scenarios", " ## Scenarios");
      const issues = checkSpecSource("F-001.md", indentedScenarios, makeFakeContext());
      expect(issues.some((i) => i.message.includes("found outside"))).toBe(false);
    });
  });

  describe("duplicate section headings", () => {
    it("rejects a duplicate ## Scenarios section", () => {
      const dupScenarios =
        VALID_SPEC +
        "\n## Scenarios\n\n### S-001-99 Ghost\nRole: student\nGiven a student\nWhen something happens\nThen something is returned\nEvidence:\n- code: src/lib/class-roster.ts#listClasses\n";
      const issues = checkSpecSource("F-001.md", dupScenarios, makeFakeContext());
      expect(
        issues.some(
          (i) => i.message.includes("Duplicate section") && i.message.includes("## Scenarios"),
        ),
      ).toBe(true);
    });

    it("rejects a duplicate ## Rules section", () => {
      const dupRules = VALID_SPEC + "\n## Rules\n- **BR-001-99:** Ghost rule.\n";
      const issues = checkSpecSource("F-001.md", dupRules, makeFakeContext());
      expect(
        issues.some(
          (i) => i.message.includes("Duplicate section") && i.message.includes("## Rules"),
        ),
      ).toBe(true);
    });
  });
});
