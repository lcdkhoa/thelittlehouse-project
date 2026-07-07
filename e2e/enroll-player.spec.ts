import { expect, test } from "@playwright/test";

/**
 * E2E — Enrollment + Course player (priority flow #2).
 *
 * All specs are `fixme` until a test DB with a seeded published course exists.
 * They document the intended coverage; unskip them one at a time as the seed
 * and `loginAs` helper come online. See docs/testing-strategy.md.
 */

test.describe("Enroll + Course player (need test DB)", () => {
  test("public course overview is visible while signed out", async ({ page }) => {
    // A published course's /courses/[slug] overview should render for anyone.
    await page.goto("/courses");
    await expect(page).toHaveURL(/\/courses/);
  });

  test.fixme("a student enrolls and reaches the player", async () => {
    // Sign in as student → open a published course → Enroll → land on /learn.
  });

  test.fixme("a password-gated module stays locked until unlocked", async () => {
    // Server-enforced gating: locked module shows the lock UI, body is withheld,
    // correct password unlocks it (module-gating.ts is unit-tested; this is the
    // end-to-end contract).
  });

  test.fixme("a schedule-gated module unlocks inside its window", async () => {
    // availableFrom in the future → locked; within window → open.
  });

  test.fixme("completing lessons advances progress and marks the course done", async () => {
    // Walk lessons, assert LessonProgress + course completion + certificate CTA.
  });
});
