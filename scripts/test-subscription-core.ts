import assert from "node:assert";
import {
  TERM_DAYS,
  canonicalDailyRate,
  remainingDays,
  effectiveTier,
  addDays,
  computeGrant,
  computeDowngrade,
} from "../src/lib/subscription-core";

const NOW = new Date("2026-06-01T00:00:00.000Z");
const MONTHLY = { free: 0, premium: 99000, ultra: 199000 };
const RANKS = { free: 0, premium: 1, ultra: 2 };
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log("✓", name);
}

check("TERM_DAYS", () => {
  assert.equal(TERM_DAYS.MONTH, 30);
  assert.equal(TERM_DAYS.YEAR, 365);
});

check("canonicalDailyRate = monthly/30", () => {
  assert.equal(canonicalDailyRate(99000), 3300);
});

check("remainingDays floors at 0 for past/null", () => {
  assert.equal(remainingDays(null, NOW), 0);
  assert.equal(remainingDays(new Date("2026-05-01T00:00:00Z"), NOW), 0);
  assert.equal(remainingDays(addDays(NOW, 15), NOW), 15);
});

check("effectiveTier: expired paid → free", () => {
  assert.equal(effectiveTier("premium", addDays(NOW, 5), NOW), "premium");
  assert.equal(effectiveTier("premium", addDays(NOW, -1), NOW), "free");
  assert.equal(effectiveTier("free", null, NOW), "free");
});

check("first buy from free (MONTH)", () => {
  const r = computeGrant({
    now: NOW,
    currentTier: "free",
    currentExpiresAt: null,
    currentMonthly: null,
    purchasedTier: "premium",
    purchasedMonthly: MONTHLY.premium,
    interval: "MONTH",
    ranks: RANKS,
  });
  assert.equal(r.eventType, "GRANT");
  assert.equal(r.tier, "premium");
  assert.equal(r.expiresAt.getTime(), addDays(NOW, 30).getTime());
});

check("first buy from free (YEAR)", () => {
  const r = computeGrant({
    now: NOW,
    currentTier: "free",
    currentExpiresAt: null,
    currentMonthly: null,
    purchasedTier: "ultra",
    purchasedMonthly: MONTHLY.ultra,
    interval: "YEAR",
    ranks: RANKS,
  });
  assert.equal(r.expiresAt.getTime(), addDays(NOW, 365).getTime());
});

check("renew same plan stacks onto current expiry", () => {
  const exp = addDays(NOW, 15);
  const r = computeGrant({
    now: NOW,
    currentTier: "premium",
    currentExpiresAt: exp,
    currentMonthly: MONTHLY.premium,
    purchasedTier: "premium",
    purchasedMonthly: MONTHLY.premium,
    interval: "MONTH",
    ranks: RANKS,
  });
  assert.equal(r.eventType, "RENEW");
  assert.equal(r.expiresAt.getTime(), addDays(exp, 30).getTime()); // 45 days from now
});

check("upgrade premium→ultra: now + 30 + floor(rem * 99/199)", () => {
  const r = computeGrant({
    now: NOW,
    currentTier: "premium",
    currentExpiresAt: addDays(NOW, 15),
    currentMonthly: MONTHLY.premium,
    purchasedTier: "ultra",
    purchasedMonthly: MONTHLY.ultra,
    interval: "MONTH",
    ranks: RANKS,
  });
  assert.equal(r.eventType, "UPGRADE");
  // bonus = floor(15 * 3300 / 6633.33) = floor(7.46) = 7
  assert.equal(r.expiresAt.getTime(), addDays(NOW, 37).getTime());
});

check("expired current is treated as first buy, not renew", () => {
  const r = computeGrant({
    now: NOW,
    currentTier: "premium",
    currentExpiresAt: addDays(NOW, -3),
    currentMonthly: MONTHLY.premium,
    purchasedTier: "premium",
    purchasedMonthly: MONTHLY.premium,
    interval: "MONTH",
    ranks: RANKS,
  });
  assert.equal(r.eventType, "GRANT");
  assert.equal(r.expiresAt.getTime(), addDays(NOW, 30).getTime());
});

check("downgrade ultra→premium: cheaper ⇒ more days", () => {
  const r = computeDowngrade({
    now: NOW,
    currentExpiresAt: addDays(NOW, 10),
    currentMonthly: MONTHLY.ultra,
    targetMonthly: MONTHLY.premium,
    targetTier: "premium",
  });
  assert.equal(r.tier, "premium");
  // days = floor(10 * 6633.33 / 3300) = floor(20.1) = 20
  assert.equal(r.expiresAt.getTime(), addDays(NOW, 20).getTime());
});

check("computeGrant throws on unknown interval", () => {
  assert.throws(
    () =>
      computeGrant({
        now: NOW,
        currentTier: "free",
        currentExpiresAt: null,
        currentMonthly: null,
        purchasedTier: "premium",
        purchasedMonthly: MONTHLY.premium,
        interval: "WEEK",
        ranks: RANKS,
      }),
    /Unknown interval/,
  );
});

console.log(`\n${passed} checks passed`);
