import type { Page } from "@playwright/test";

/**
 * Shared E2E helpers. Kept intentionally thin — expand as flows come online.
 *
 * When a test DB exists (see docs/testing-strategy.md → "Enabling real E2E"),
 * add a `loginAs(role)` that authenticates a seeded user and persists the
 * session via `storageState`, so authoring/enrollment/payment specs can start
 * already signed in instead of driving the login form every time.
 */

/** Seeded test accounts. Fill these in once the seed provisions test users. */
export const TEST_USERS = {
  admin: { email: "admin@test.local", password: "test-password-123" },
  teacher: { email: "teacher@test.local", password: "test-password-123" },
  student: { email: "student@test.local", password: "test-password-123" },
} as const;

/** Drive the login form UI end-to-end (used once a test DB is wired up). */
export async function loginViaForm(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
}
