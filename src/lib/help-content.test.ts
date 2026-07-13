import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getAllGroups, getGroupBySlug, HELP_GROUP_ORDER } from "./help-content";

let dir: string;

function writeFixture(slug: string, frontmatter: string, body = "hello") {
  fs.writeFileSync(path.join(dir, `${slug}.mdx`), `---\n${frontmatter}\n---\n\n${body}\n`);
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "help-content-"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("getAllGroups", () => {
  it("parses frontmatter and sorts by HELP_GROUP_ORDER, not filename", () => {
    writeFixture("quiz", 'title:\n  en: "Quiz"\n  vi: "Quiz VI"\ndescription:\n  en: "d"\n  vi: "d"');
    writeFixture(
      "getStarted",
      'title:\n  en: "Getting started"\n  vi: "Bat dau"\ndescription:\n  en: "d"\n  vi: "d"',
    );

    const groups = getAllGroups(dir);

    expect(groups.map((g) => g.slug)).toEqual(["getStarted", "quiz"]);
    expect(HELP_GROUP_ORDER.indexOf("getStarted")).toBeLessThan(HELP_GROUP_ORDER.indexOf("quiz"));
  });

  it('defaults status to "ready" and does not leak the raw content field', () => {
    writeFixture("quiz", 'title:\n  en: "Quiz"\n  vi: "Quiz VI"\ndescription:\n  en: "d"\n  vi: "d"');

    const [group] = getAllGroups(dir);

    expect(group.status).toBe("ready");
    expect(group).not.toHaveProperty("content");
  });

  it("reads an explicit comingSoon status", () => {
    writeFixture(
      "backup",
      'title:\n  en: "Backup"\n  vi: "Sao luu"\ndescription:\n  en: "d"\n  vi: "d"\nstatus: comingSoon',
    );

    expect(getAllGroups(dir)[0].status).toBe("comingSoon");
  });

  it("throws when required bilingual frontmatter is missing", () => {
    writeFixture("broken", 'title:\n  en: "Only English"');

    expect(() => getAllGroups(dir)).toThrow(/missing required frontmatter/);
  });
});

describe("getGroupBySlug", () => {
  it("returns the parsed group including its raw MDX body", () => {
    writeFixture(
      "quiz",
      'title:\n  en: "Quiz"\n  vi: "Quiz VI"\ndescription:\n  en: "d"\n  vi: "d"',
      "## Heading\n\nBody text.",
    );

    const group = getGroupBySlug("quiz", dir);

    expect(group?.content.trim()).toBe("## Heading\n\nBody text.");
  });

  it("returns null for an unknown slug", () => {
    expect(getGroupBySlug("does-not-exist", dir)).toBeNull();
  });
});
