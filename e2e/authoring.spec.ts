import { test } from "@playwright/test";

/**
 * E2E — Authoring (/teach editor) (priority flow #4).
 *
 * `fixme` until a test DB + a signed-in teacher session (`loginAs('teacher')`)
 * exist. These cover the teacher's create → author → publish path.
 * See docs/testing-strategy.md.
 */

test.describe("Authoring — /teach (need test DB)", () => {
  test.fixme("teacher creates a course, module, and lesson", async () => {
    // /teach → New course → add module → add reading lesson.
  });

  test.fixme("block editor saves Tiptap content to the lesson", async () => {
    // Type in the block editor, autosave/save, reload → content persists (R2).
  });

  test.fixme("teacher builds a quiz and it is answerable in the player", async () => {
    // Add QUIZ lesson + questions → preview as learner → submit → scored.
  });

  test.fixme("publishing a course makes it visible on /courses", async () => {
    // DRAFT → PUBLIC transition surfaces the course to learners.
  });

  test.fixme("teachers are blocked from the learner experience", async () => {
    // D-150: teachers cannot enroll/learn.
  });
});
