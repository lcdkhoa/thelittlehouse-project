import { expect, test } from "@playwright/test";
import { TEST_USERS, loginViaForm } from "./helpers";

/**
 * E2E — Authentication (priority flow #1).
 *
 * The DB-free smokes below run today against a dev server. Flows that need a
 * seeded user (real sign-in, signup, email verification) are `fixme` until a
 * test database is available — see docs/testing-strategy.md.
 */

test.describe("Auth — smoke (no DB)", () => {
  test("login page renders the sign-in form", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel(/password|mật khẩu/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /sign in|đăng nhập/i })).toBeVisible();
  });

  test("has a link to the sign-up page", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("link", { name: /sign up|đăng ký|tạo tài khoản/i }).click();
    await expect(page).toHaveURL(/\/signup/);
  });

  test("visiting a protected route while signed out redirects to /login", async ({ page }) => {
    await page.goto("/account");
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("Auth — full flows (need test DB)", () => {
  test.fixme("signs in a seeded student and lands on the courses page", async ({ page }) => {
    await loginViaForm(page, TEST_USERS.student.email, TEST_USERS.student.password);
    await expect(page).toHaveURL(/\/courses/);
  });

  test.fixme("rejects wrong credentials with an error message", async ({ page }) => {
    await loginViaForm(page, TEST_USERS.student.email, "wrong-password");
    await expect(page.getByRole("alert")).toBeVisible();
  });

  test.fixme("signup → email verification gate → verified sign-in", async () => {
    // Register with a role, assert the "verify your email" gate, consume the
    // verification token (via the email adapter test hook), then sign in.
  });

  test.fixme("admin role cannot be self-assigned at signup", async () => {
    // The signup role selector must clamp admin out (see docs/auth.md).
  });
});
