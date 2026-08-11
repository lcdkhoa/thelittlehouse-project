import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  getAllGroups,
  getGroupBySlug,
  HELP_GROUP_ORDER,
  TEACHER_HELP_GROUP_ORDER,
} from "./help-content";
import {
  extractSections,
  getHelpNav,
  HELP_NAV_CATEGORIES,
} from "./help-content";
import { getHelpSearchIndex } from "./help-content";

let dir: string;

/**
 * Creates a `.html` help file with the required <!-- meta ... --> block.
 *
 * `meta` keys accepted: title-vi, title-en, description-vi, description-en, status.
 * `body` is the raw HTML after the comment block.
 */
function writeFixture(
  slug: string,
  meta: Record<string, string>,
  body = "<p>hello</p>",
) {
  const metaLines = Object.entries(meta)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
  const content = `<!-- meta\n${metaLines}\n-->\n${body}\n`;
  fs.writeFileSync(path.join(dir, `${slug}.html`), content, "utf8");
}

function defaultMeta(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    "title-vi": "Quiz VI",
    "title-en": "Quiz",
    "description-vi": "Mô tả",
    "description-en": "Description",
    ...overrides,
  };
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "help-content-"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

// ─── getAllGroups ─────────────────────────────────────────────────────────────

describe("getAllGroups", () => {
  it("parses meta comment and sorts by HELP_GROUP_ORDER, not filename", () => {
    writeFixture("quiz", {
      "title-vi": "Quiz VI",
      "title-en": "Quiz",
      "description-vi": "d",
      "description-en": "d",
    });
    writeFixture("getStarted", {
      "title-vi": "Bắt đầu",
      "title-en": "Getting started",
      "description-vi": "d",
      "description-en": "d",
    });

    const groups = getAllGroups(dir);

    expect(groups.map((g) => g.slug)).toEqual(["getStarted", "quiz"]);
    expect(HELP_GROUP_ORDER.indexOf("getStarted")).toBeLessThan(
      HELP_GROUP_ORDER.indexOf("quiz"),
    );
  });

  it("sorts a slug outside HELP_GROUP_ORDER to the end", () => {
    writeFixture("quiz", defaultMeta());
    writeFixture("unknownTopic", {
      "title-vi": "Unknown VI",
      "title-en": "Unknown",
      "description-vi": "d",
      "description-en": "d",
    });

    const groups = getAllGroups(dir);

    expect(groups.map((g) => g.slug)).toEqual(["quiz", "unknownTopic"]);
  });

  it('defaults status to "ready" and does not leak the raw content field', () => {
    writeFixture("quiz", defaultMeta());

    const [group] = getAllGroups(dir);

    expect(group.status).toBe("ready");
    expect(group).not.toHaveProperty("content");
  });

  it("reads an explicit comingSoon status", () => {
    writeFixture(
      "backup",
      {
        "title-vi": "Sao lưu",
        "title-en": "Backup",
        "description-vi": "d",
        "description-en": "d",
        status: "comingSoon",
      },
    );

    expect(getAllGroups(dir)[0].status).toBe("comingSoon");
  });

  it("throws when required meta keys are missing", () => {
    // Missing description-vi
    fs.writeFileSync(
      path.join(dir, "broken.html"),
      "<!-- meta\ntitle-vi: X\ntitle-en: X\ndescription-en: d\n-->\n<p>body</p>",
      "utf8",
    );

    expect(() => getAllGroups(dir)).toThrow(/missing required frontmatter/);
  });

  it("throws when the meta comment block is absent", () => {
    fs.writeFileSync(
      path.join(dir, "broken.html"),
      "<p>No meta comment at all</p>",
      "utf8",
    );

    expect(() => getAllGroups(dir)).toThrow(/missing required.*meta/);
  });
});

// ─── getGroupBySlug ──────────────────────────────────────────────────────────

describe("getGroupBySlug", () => {
  it("returns the parsed group including its HTML body", () => {
    writeFixture("quiz", defaultMeta(), "<h2 id='heading'>Heading</h2><p>Body text.</p>");

    const group = getGroupBySlug("quiz", dir);

    expect(group?.content).toContain("Body text.");
    expect(group?.content).toContain("<h2");
  });

  it("returns null for an unknown slug", () => {
    expect(getGroupBySlug("does-not-exist", dir)).toBeNull();
  });

  it("reads title and description from HTML meta comment", () => {
    writeFixture("quiz", {
      "title-vi": "Bài kiểm tra",
      "title-en": "Quiz",
      "description-vi": "Mô tả VI",
      "description-en": "Description EN",
    });

    const group = getGroupBySlug("quiz", dir);

    expect(group?.title).toEqual({ vi: "Bài kiểm tra", en: "Quiz" });
    expect(group?.description).toEqual({ vi: "Mô tả VI", en: "Description EN" });
  });
});

// ─── extractSections (HTML path) ─────────────────────────────────────────────

describe("extractSections — HTML path", () => {
  it("collects h2 headings per locale section", () => {
    const content = [
      '<section data-locale="en">',
      '  <h2 id="add-questions">Add questions to a quiz</h2>',
      "  <p>Some text</p>",
      '  <h2 id="shared-bank">Shared question bank</h2>',
      "</section>",
      '<section data-locale="vi">',
      '  <h2 id="them-cau-hoi">Thêm câu hỏi</h2>',
      "</section>",
    ].join("\n");

    expect(extractSections(content)).toEqual({
      en: [
        { id: "add-questions", text: "Add questions to a quiz" },
        { id: "shared-bank", text: "Shared question bank" },
      ],
      vi: [{ id: "them-cau-hoi", text: "Thêm câu hỏi" }],
    });
  });

  it("strips inner HTML tags from heading text", () => {
    const content = [
      '<section data-locale="en">',
      '  <h2 id="quiz-proctoring">Quiz &amp; <strong>Proctoring</strong></h2>',
      "</section>",
    ].join("\n");

    const sections = extractSections(content);
    expect(sections.en[0].text).toBe("Quiz & Proctoring");
  });

  it("returns empty arrays when no locale sections present", () => {
    const content = "<h2 id='orphan'>Orphan</h2><p>No locale wrapper</p>";

    expect(extractSections(content)).toEqual({ en: [], vi: [] });
  });
});

// ─── extractSections (legacy MDX path) ───────────────────────────────────────

describe("extractSections — legacy MDX path", () => {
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

// ─── HELP_NAV_CATEGORIES ─────────────────────────────────────────────────────

describe("HELP_NAV_CATEGORIES", () => {
  it("covers every group in TEACHER_HELP_GROUP_ORDER exactly once", () => {
    const inCategories = HELP_NAV_CATEGORIES.flatMap((category) => category.groups);
    expect([...inCategories].sort()).toEqual([...TEACHER_HELP_GROUP_ORDER].sort());
  });
});

// ─── getHelpNav ───────────────────────────────────────────────────────────────

describe("getHelpNav", () => {
  it("groups HTML topics into categories with per-locale sections", () => {
    writeFixture(
      "getStarted",
      {
        "title-vi": "Bắt đầu",
        "title-en": "Getting started",
        "description-vi": "d",
        "description-en": "d",
      },
      [
        '<section data-locale="en">',
        '  <h2 id="first-steps">First steps</h2>',
        "</section>",
      ].join("\n"),
    );
    writeFixture(
      "quiz",
      {
        "title-vi": "Quiz VI",
        "title-en": "Quiz",
        "description-vi": "d",
        "description-en": "d",
      },
      [
        '<section data-locale="vi">',
        '  <h2 id="ra-de">Ra de</h2>',
        "</section>",
      ].join("\n"),
    );

    const nav = getHelpNav(dir);

    expect(nav.map((category) => category.id)).toEqual(["start", "teach"]);
    expect(nav[0].groups[0].slug).toBe("getStarted");
    expect(nav[0].groups[0].sections.en).toEqual([{ id: "first-steps", text: "First steps" }]);
    expect(nav[1].groups[0].sections.vi).toEqual([{ id: "ra-de", text: "Ra de" }]);
  });

  it("drops categories whose groups have no content file", () => {
    writeFixture("billing", {
      "title-vi": "Thanh toán",
      "title-en": "Billing",
      "description-vi": "d",
      "description-en": "d",
    });

    expect(getHelpNav(dir).map((category) => category.id)).toEqual(["account"]);
  });
});

// ─── getHelpSearchIndex (HTML path) ──────────────────────────────────────────

describe("getHelpSearchIndex — HTML path", () => {
  it("emits one entry per locale + section, with the group title resolved", () => {
    writeFixture(
      "quiz",
      {
        "title-vi": "Quiz",
        "title-en": "Quizzes",
        "description-vi": "d",
        "description-en": "d",
      },
      [
        '<section data-locale="en">',
        '  <h2 id="add-questions">Add questions</h2>',
        "  <p>Eight question types are supported.</p>",
        "</section>",
        '<section data-locale="vi">',
        '  <h2 id="them-cau-hoi">Them cau hoi</h2>',
        "  <p>Ho tro tam loai cau hoi.</p>",
        "</section>",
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

  it("strips HTML tags from body text", () => {
    writeFixture(
      "quiz",
      defaultMeta({
        "title-vi": "Quiz",
        "title-en": "Quizzes",
      }),
      [
        '<section data-locale="en">',
        '  <h2 id="section-1">Section</h2>',
        "  <p>Text with <strong>bold</strong> and <a href='/'>link</a>.</p>",
        "</section>",
      ].join("\n"),
    );

    const [entry] = getHelpSearchIndex(dir);
    expect(entry.text).toBe("Text with bold and link.");
    expect(entry.text).not.toContain("<");
  });

  it("decodes HTML entities in the body text", () => {
    writeFixture(
      "classroom",
      defaultMeta({
        "title-vi": "Lớp học",
        "title-en": "Classroom",
      }),
      [
        '<section data-locale="en">',
        '  <h2 id="announcements">Announcements</h2>',
        "  <p>In the course editor toolbar, next to Backup &amp; Restore.</p>",
        "</section>",
      ].join("\n"),
    );

    const [entry] = getHelpSearchIndex(dir);
    expect(entry.text).toBe("In the course editor toolbar, next to Backup & Restore.");
    expect(entry.text).not.toContain("&amp;");
  });

  it("ignores content in sections with no h2 heading", () => {
    writeFixture(
      "quiz",
      defaultMeta(),
      [
        '<section data-locale="en">',
        "  <p>Intro text with no heading.</p>",
        "</section>",
      ].join("\n"),
    );

    // Expect no entries since there's no h2
    expect(getHelpSearchIndex(dir)).toHaveLength(0);
  });
});
