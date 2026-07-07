import { test } from "@playwright/test";

/**
 * E2E — Payment + Entitlements (priority flow #3).
 *
 * The VietQR flow is: internal /order page → manual admin confirmation
 * (PATCH /api/admin/orders/[orderCode]/status) → tier extended. `fixme` until a
 * test DB + a way to drive/stub the admin confirmation exist.
 * See docs/testing-strategy.md and docs/md/07-*.md.
 */

test.describe("Payment + Entitlements (need test DB)", () => {
  test.fixme("pricing page renders typed plan values", async ({ page }) => {
    await page.goto("/pricing");
    // free → premium → ultra columns with monthly prices from PlanPrice.
  });

  test.fixme("checkout creates a pending order and shows the VietQR page", async () => {
    // POST /api/payments/checkout (VietQR) → redirect to /order with a QR.
  });

  test.fixme("admin confirmation upgrades the buyer's tier", async () => {
    // Admin PATCHes the order to PAID → buyer's tierExpiresAt extends.
  });

  test.fixme("a premium-gated feature is locked for a free user, unlocked after upgrade", async () => {
    // e.g. module_access_lock / customize_appearance gate flips post-upgrade.
  });

  test.fixme("quota gate blocks the (limit+1)th private course for the owner's tier", async () => {
    // max_private_courses: free = 0 → creating a PRIVATE course is FEATURE_LOCKED.
  });
});
