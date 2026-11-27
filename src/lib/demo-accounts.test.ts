import { describe, expect, it } from "vitest";
import {
  DEMO_ACCOUNT_DOMAIN,
  DEMO_ACCOUNT_MAX_PER_ROLE,
  DEMO_TIER_DAYS,
  demoEmail,
  demoEmailPrefix,
  demoName,
  demoTeacherTierPatch,
  generateDemoPassword,
  nextDemoNumbers,
  parseDemoNumber,
} from "./demo-accounts";

describe("demoEmailPrefix", () => {
  it("returns the fixed Vietnamese prefix per role", () => {
    expect(demoEmailPrefix("teacher")).toBe("giaovien");
    expect(demoEmailPrefix("student")).toBe("hocsinh");
  });
});

describe("parseDemoNumber", () => {
  it("extracts the numeric suffix from a matching demo email", () => {
    expect(parseDemoNumber(`giaovien07@${DEMO_ACCOUNT_DOMAIN}`, "teacher")).toBe(7);
    expect(parseDemoNumber(`hocsinh01@${DEMO_ACCOUNT_DOMAIN}`, "student")).toBe(1);
  });

  it("returns null for a non-matching email (wrong role, wrong domain, real user)", () => {
    expect(parseDemoNumber(`hocsinh01@${DEMO_ACCOUNT_DOMAIN}`, "teacher")).toBeNull();
    expect(parseDemoNumber("giaovien07@gmail.com", "teacher")).toBeNull();
    expect(parseDemoNumber("khoa@example.com", "teacher")).toBeNull();
  });
});

describe("nextDemoNumbers", () => {
  it("starts at 1 when no demo account exists yet for the role", () => {
    expect(nextDemoNumbers([], "teacher", 3)).toEqual([1, 2, 3]);
  });

  it("continues after the highest existing number, ignoring the other role", () => {
    const existing = [
      `giaovien01@${DEMO_ACCOUNT_DOMAIN}`,
      `giaovien02@${DEMO_ACCOUNT_DOMAIN}`,
      `hocsinh05@${DEMO_ACCOUNT_DOMAIN}`, // other role — must not shift the teacher counter
    ];
    expect(nextDemoNumbers(existing, "teacher", 2)).toEqual([3, 4]);
  });

  it("ignores emails that don't match the demo pattern at all", () => {
    const existing = ["random-teacher@example.com"];
    expect(nextDemoNumbers(existing, "teacher", 1)).toEqual([1]);
  });
});

describe("demoEmail / demoName", () => {
  it("pads the number to 2 digits", () => {
    expect(demoEmail("teacher", 7)).toBe(`giaovien07@${DEMO_ACCOUNT_DOMAIN}`);
    expect(demoEmail("student", 12)).toBe(`hocsinh12@${DEMO_ACCOUNT_DOMAIN}`);
  });

  it("builds a Vietnamese display name with the same padding", () => {
    expect(demoName("teacher", 7)).toBe("Giáo viên demo 07");
    expect(demoName("student", 12)).toBe("Học sinh demo 12");
  });
});

describe("DEMO_ACCOUNT_MAX_PER_ROLE", () => {
  it("is 99 (2-digit suffix cap)", () => {
    expect(DEMO_ACCOUNT_MAX_PER_ROLE).toBe(99);
  });
});

describe("generateDemoPassword", () => {
  it("returns a 12-character URL-safe string, different each call", () => {
    const a = generateDemoPassword();
    const b = generateDemoPassword();
    expect(a).toHaveLength(12);
    expect(a).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(a).not.toBe(b);
  });
});

describe("demoTeacherTierPatch", () => {
  const now = new Date("2026-11-25T00:00:00.000Z");
  const target = new Date(now.getTime() + DEMO_TIER_DAYS * 24 * 60 * 60 * 1000);

  it("returns null for non-teacher roles (rule 1)", () => {
    expect(
      demoTeacherTierPatch({ role: "student", tier: "ultra", tierExpiresAt: null }, now),
    ).toBeNull();
  });

  it("grants a fresh Ultra from first real login when effective tier is free (rule 2)", () => {
    expect(
      demoTeacherTierPatch({ role: "teacher", tier: "free", tierExpiresAt: null }, now),
    ).toEqual({ tier: "ultra", tierStartedAt: now, tierExpiresAt: target });
  });

  it("grants a fresh Ultra when a stored Ultra has already expired (rule 2, past expiry)", () => {
    const past = new Date("2026-11-15T00:00:00.000Z");
    expect(
      demoTeacherTierPatch({ role: "teacher", tier: "ultra", tierExpiresAt: past }, now),
    ).toEqual({ tier: "ultra", tierStartedAt: now, tierExpiresAt: target });
  });

  it("re-anchors an active Ultra whose expiry is before now+14d (rule 3)", () => {
    const earlier = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const result = demoTeacherTierPatch(
      { role: "teacher", tier: "ultra", tierExpiresAt: earlier },
      now,
    );
    expect(result).toEqual({ tier: "ultra", tierExpiresAt: target });
    expect(result).not.toHaveProperty("tierStartedAt");
  });

  it("keeps an active Ultra that already expires after now+14d (rule 4)", () => {
    const later = new Date(target.getTime() + 24 * 60 * 60 * 1000);
    expect(
      demoTeacherTierPatch({ role: "teacher", tier: "ultra", tierExpiresAt: later }, now),
    ).toBeNull();
  });

  it("keeps a perpetual Ultra (no expiry) unchanged (rule 5)", () => {
    expect(
      demoTeacherTierPatch({ role: "teacher", tier: "ultra", tierExpiresAt: null }, now),
    ).toBeNull();
  });

  it("returns null for any other paid tier (rule 6)", () => {
    expect(
      demoTeacherTierPatch({ role: "teacher", tier: "premium", tierExpiresAt: target }, now),
    ).toBeNull();
  });

  it("grants a fresh Ultra WITH tierStartedAt when expired 2d ago (still inside core grace window)", () => {
    const expired2d = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
    expect(
      demoTeacherTierPatch({ role: "teacher", tier: "ultra", tierExpiresAt: expired2d }, now),
    ).toEqual({ tier: "ultra", tierStartedAt: now, tierExpiresAt: target });
  });

  it("keeps an active Ultra with >14d left (20d) unchanged", () => {
    const plus20d = new Date(now.getTime() + 20 * 24 * 60 * 60 * 1000);
    expect(
      demoTeacherTierPatch({ role: "teacher", tier: "ultra", tierExpiresAt: plus20d }, now),
    ).toBeNull();
  });

  it("returns null when expiry exactly equals now+14d (boundary)", () => {
    expect(
      demoTeacherTierPatch({ role: "teacher", tier: "ultra", tierExpiresAt: target }, now),
    ).toBeNull();
  });
});
