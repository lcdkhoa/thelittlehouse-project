import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getAllGroups, getGroupBySlug, HELP_GROUP_ORDER } from "./help-content";
import { extractSections, getHelpNav, HELP_NAV_CATEGORIES } from "./help-content";
import { getHelpSearchIndex } from "./help-content";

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
    writeFixture(
      "quiz",
      'title:\n  en: "Quiz"\n  vi: "Quiz VI"\ndescription:\n  en: "d"\n  vi: "d"',
    );
    writeFixture(
      "getStarted",
      'title:\n  en: "Getting started"\n  vi: "Bat dau"\ndescription:\n  en: "d"\n  vi: "d"',
    );

    const groups = getAllGroups(dir);

    expect(groups.map((g) => g.slug)).toEqual(["getStarted", "quiz"]);
    expect(HELP_GROUP_ORDER.indexOf("getStarted")).toBeLessThan(HELP_GROUP_ORDER.indexOf("quiz"));
  });

  it("sorts a slug outside HELP_GROUP_ORDER to the end", () => {
    writeFixture(
      "quiz",
      'title:\n  en: "Quiz"\n  vi: "Quiz VI"\ndescription:\n  en: "d"\n  vi: "d"',
    );
    writeFixture(
      "unknownTopic",
      'title:\n  en: "Unknown"\n  vi: "Unknown VI"\ndescription:\n  en: "d"\n  vi: "d"',
    );

    const groups = getAllGroups(dir);

    expect(groups.map((g) => g.slug)).toEqual(["quiz", "unknownTopic"]);
  });

  it('defaults status to "ready" and does not leak the raw content field', () => {
    writeFixture(
      "quiz",
      'title:\n  en: "Quiz"\n  vi: "Quiz VI"\ndescription:\n  en: "d"\n  vi: "d"',
    );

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

describe("extractSections", () => {
  it("collects h2 headings per locale block, with github-slugger anchors", () => {
    const content = [
      '<LocaleContent locale="en">',
      "",
      "## Add questions to a quiz",
      "",
      "### A sub heading",
      "",
      "## Shared question bank",
      "",
      "</LocaleContent>",
      "",
      '<LocaleContent locale="vi">',
      "",
      "## Thêm câu hỏi",
      "",
      "</LocaleContent>",
    ].join("\n");

    expect(extractSections(content)).toEqual({
      en: [
        { id: "add-questions-to-a-quiz", text: "Add questions to a quiz" },
        { id: "shared-question-bank", text: "Shared question bank" },
      ],
      vi: [{ id: "thêm-câu-hỏi", text: "Thêm câu hỏi" }],
    });
  });

  it("suffixes duplicate anchors the way rehype-slug does, counting h3s too", () => {
    const content = [
      '<LocaleContent locale="en">',
      "## Overview",
      "### Overview",
      "## Overview",
      "</LocaleContent>",
    ].join("\n");

    // The h3 consumes "overview-1", so the second h2 must be "overview-2".
    expect(extractSections(content).en).toEqual([
      { id: "overview", text: "Overview" },
      { id: "overview-2", text: "Overview" },
    ]);
  });

  it("ignores headings inside fenced code blocks", () => {
    const content = [
      '<LocaleContent locale="en">',
      "## Real heading",
      "```md",
      "## Not a heading",
      "```",
      "</LocaleContent>",
    ].join("\n");

    expect(extractSections(content).en).toEqual([{ id: "real-heading", text: "Real heading" }]);
  });

  it("strips inline markdown from the heading text before slugging", () => {
    const content = [
      '<LocaleContent locale="en">',
      "## Use the `Steps` **block**",
      "</LocaleContent>",
    ].join("\n");

    expect(extractSections(content).en).toEqual([
      { id: "use-the-steps-block", text: "Use the Steps block" },
    ]);
  });
});

describe("HELP_NAV_CATEGORIES", () => {
  it("covers every group in HELP_GROUP_ORDER exactly once", () => {
    const inCategories = HELP_NAV_CATEGORIES.flatMap((category) => category.groups);
    expect([...inCategories].sort()).toEqual([...HELP_GROUP_ORDER].sort());
  });
});

describe("getHelpNav", () => {
  it("groups parsed topics into categories, each carrying its per-locale sections", () => {
    writeFixture(
      "getStarted",
      'title:\n  en: "Getting started"\n  vi: "Bat dau"\ndescription:\n  en: "d"\n  vi: "d"',
      '<LocaleContent locale="en">\n\n## First steps\n\n</LocaleContent>',
    );
    writeFixture(
      "quiz",
      'title:\n  en: "Quiz"\n  vi: "Quiz VI"\ndescription:\n  en: "d"\n  vi: "d"',
      '<LocaleContent locale="vi">\n\n## Ra de\n\n</LocaleContent>',
    );

    const nav = getHelpNav(dir);

    expect(nav.map((category) => category.id)).toEqual(["start", "teach"]);
    expect(nav[0].groups[0].slug).toBe("getStarted");
    expect(nav[0].groups[0].sections.en).toEqual([{ id: "first-steps", text: "First steps" }]);
    expect(nav[1].groups[0].sections.vi).toEqual([{ id: "ra-de", text: "Ra de" }]);
  });

  it("drops categories whose groups have no content file", () => {
    writeFixture(
      "billing",
      'title:\n  en: "Billing"\n  vi: "Thanh toan"\ndescription:\n  en: "d"\n  vi: "d"',
    );

    expect(getHelpNav(dir).map((category) => category.id)).toEqual(["account"]);
  });
});

describe("getHelpSearchIndex", () => {
  it("emits one entry per locale + section, with the group title resolved", () => {
    writeFixture(
      "quiz",
      'title:\n  en: "Quizzes"\n  vi: "Quiz"\ndescription:\n  en: "d"\n  vi: "d"',
      [
        '<LocaleContent locale="en">',
        "## Add questions",
        "Eight question types are supported.",
        "</LocaleContent>",
        '<LocaleContent locale="vi">',
        "## Them cau hoi",
        "Ho tro tam loai cau hoi.",
        "</LocaleContent>",
      ].join("\n"),
    );

    const index = getHelpSearchIndex(dir);

    expect(index).toEqual([
      {
        locale: "en",
        slug: "quiz",
        sectionId: "add-questions",
        groupTitle: "Quizzes",
        sectionTitle: "Add questions",
        text: "Eight question types are supported.",
      },
      {
        locale: "vi",
        slug: "quiz",
        sectionId: "them-cau-hoi",
        groupTitle: "Quiz",
        sectionTitle: "Them cau hoi",
        text: "Ho tro tam loai cau hoi.",
      },
    ]);
  });

  it("keeps <Step> titles and drops the surrounding JSX", () => {
    writeFixture(
      "quiz",
      'title:\n  en: "Quizzes"\n  vi: "Quiz"\ndescription:\n  en: "d"\n  vi: "d"',
      [
        '<LocaleContent locale="en">',
        "## Question bank",
        "<Steps>",
        '  <Step title="Import from a Word file" image="quiz/import">',
        "    Upload a .docx to add many questions at once.",
        "  </Step>",
        "</Steps>",
        "</LocaleContent>",
      ].join("\n"),
    );

    const [entry] = getHelpSearchIndex(dir);

    expect(entry.text).toBe(
      "Import from a Word file Upload a .docx to add many questions at once.",
    );
    expect(entry.text).not.toContain("<");
  });

  it("ignores content before the first heading in a locale block", () => {
    writeFixture(
      "quiz",
      'title:\n  en: "Quizzes"\n  vi: "Quiz"\ndescription:\n  en: "d"\n  vi: "d"',
      ['<LocaleContent locale="en">', "Intro line with no heading.", "</LocaleContent>"].join("\n"),
    );

    expect(getHelpSearchIndex(dir)).toEqual([]);
  });

  it("decodes HTML entities in the section body", () => {
    writeFixture(
      "classroom",
      'title:\n  en: "Classroom"\n  vi: "Lop hoc"\ndescription:\n  en: "d"\n  vi: "d"',
      [
        '<LocaleContent locale="en">',
        "## Send classroom announcements",
        "In the course editor toolbar, next to Backup &amp; Restore.",
        "</LocaleContent>",
      ].join("\n"),
    );

    const [entry] = getHelpSearchIndex(dir);

    expect(entry.text).toBe("In the course editor toolbar, next to Backup & Restore.");
    expect(entry.text).not.toContain("&amp;");
  });

  it("collapses JSX string-literal brace escapes in the section body", () => {
    writeFixture(
      "classroom",
      'title:\n  en: "Classroom"\n  vi: "Lop hoc"\ndescription:\n  en: "d"\n  vi: "d"',
      [
        '<LocaleContent locale="en">',
        "## Per-lesson discussion",
        "Same view your students use, at /courses/{'{'}slug{'}'}/learn.",
        "</LocaleContent>",
      ].join("\n"),
    );

    const [entry] = getHelpSearchIndex(dir);

    expect(entry.text).toBe("Same view your students use, at /courses/{slug}/learn.");
    expect(entry.text).not.toContain("{'");
    expect(entry.text).not.toContain("'}");
  });

  it("skips content inside a fenced code block, including a fake heading", () => {
    writeFixture(
      "backup",
      'title:\n  en: "Backup"\n  vi: "Sao luu"\ndescription:\n  en: "d"\n  vi: "d"',
      [
        '<LocaleContent locale="en">',
        "## Real section",
        "Body before the fence.",
        "```md",
        "## Not a real heading",
        "fenced text should not appear",
        "```",
        "Body after the fence.",
        "</LocaleContent>",
      ].join("\n"),
    );

    const [entry] = getHelpSearchIndex(dir);

    expect(entry.sectionTitle).toBe("Real section");
    expect(entry.text).toBe("Body before the fence. Body after the fence.");
    expect(entry.text).not.toContain("fenced text");
    expect(entry.text).not.toContain("Not a real heading");
  });

  it("ignores a heading (and an orphan sub-heading) that appears outside any locale block", () => {
    writeFixture(
      "backup",
      'title:\n  en: "Backup"\n  vi: "Sao luu"\ndescription:\n  en: "d"\n  vi: "d"',
      [
        "## Stray heading before any locale block",
        "### Stray sub-heading, no open section",
        '<LocaleContent locale="en">',
        "## Real heading",
        "Body text.",
        "</LocaleContent>",
      ].join("\n"),
    );

    const index = getHelpSearchIndex(dir);

    expect(index).toEqual([
      {
        locale: "en",
        slug: "backup",
        sectionId: "real-heading",
        groupTitle: "Backup",
        sectionTitle: "Real heading",
        text: "Body text.",
      },
    ]);
  });

  it("decodes HTML entities and JSX brace escapes in h3 heading text folded into the body", () => {
    writeFixture(
      "backup",
      'title:\n  en: "Backup"\n  vi: "Sao luu"\ndescription:\n  en: "d"\n  vi: "d"',
      [
        '<LocaleContent locale="en">',
        "## Course tools",
        "### Backup &amp; Restore {'{'}beta{'}'}",
        "See the toolbar for details.",
        "</LocaleContent>",
      ].join("\n"),
    );

    const [entry] = getHelpSearchIndex(dir);

    expect(entry.text).toBe("Backup & Restore {beta} See the toolbar for details.");
    expect(entry.text).not.toContain("&amp;");
    expect(entry.text).not.toContain("{'");
    expect(entry.text).not.toContain("'}");
  });
});
