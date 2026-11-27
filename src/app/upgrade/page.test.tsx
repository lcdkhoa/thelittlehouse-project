import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import UpgradePage from "./page";
import type { UpgradeFormProps } from "./UpgradeForm";

const redirect = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  redirect: (url: string) => redirect(url),
}));

const getRequestBrand = vi.fn();
vi.mock("@/brands/server", () => ({
  getRequestBrand: () => getRequestBrand(),
}));

const getCurrentUser = vi.fn();
vi.mock("@/lib/auth", () => ({
  getCurrentUser: () => getCurrentUser(),
}));

vi.mock("@/i18n/server", () => ({
  getT: async () => (key: string) => key,
}));

vi.mock("@/lib/page-metadata", () => ({
  pageTitleFromKey: vi.fn(() => ({ title: "Upgrade" })),
}));

const mockFindUniquePlan = vi.fn();
vi.mock("@/lib/prisma", () => ({
  prisma: {
    plan: { findUnique: (...args: unknown[]) => mockFindUniquePlan(...args) },
  },
}));

const getPlanContext = vi.fn();
vi.mock("@/lib/subscription", () => ({
  getPlanContext: () => getPlanContext(),
}));

const resolveCheckoutDiscount = vi.fn();
vi.mock("@/lib/discounts", () => ({
  resolveCheckoutDiscount: (...args: unknown[]) => resolveCheckoutDiscount(...args),
}));

let capturedProps: UpgradeFormProps | null = null;
vi.mock("./UpgradeForm", () => ({
  default: (props: UpgradeFormProps) => {
    capturedProps = props;
    return <div data-testid="upgrade-form" />;
  },
}));

const NOW = new Date("2026-12-04T00:00:00.000Z");
const GRACE_EXPIRY = new Date("2026-12-01T00:00:00.000Z");
const ACTIVE_EXPIRY = new Date("2026-12-14T00:00:00.000Z");

const plansByKey: Record<string, unknown> = {
  free: {
    key: "free",
    name: "Free",
    prices: [],
  },
  premium: {
    key: "premium",
    name: "Premium",
    prices: [{ interval: "MONTH", amount: 99000 }],
  },
  ultra: {
    key: "ultra",
    name: "Ultra",
    prices: [{ interval: "MONTH", amount: 199000 }],
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  capturedProps = null;
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  getRequestBrand.mockResolvedValue({ flags: { billing: true } });
  getPlanContext.mockResolvedValue({
    ranks: { free: 0, premium: 1, ultra: 2 },
    monthly: { free: 0, premium: 99000, ultra: 199000 },
  });
  resolveCheckoutDiscount.mockResolvedValue(null);
  mockFindUniquePlan.mockImplementation(
    async ({ where }: { where: { key: string } }) => plansByKey[where.key] ?? null,
  );
});

afterEach(() => {
  vi.useRealTimers();
});

describe("UpgradePage — grace phase flow (D-471 P1)", () => {
  it("treats lower-ranked target as a fresh purchase (isDowngrade=false, bonusDays=0) when user is in grace", async () => {
    getCurrentUser.mockResolvedValue({
      id: "u1",
      tier: "ultra",
      tierExpiresAt: GRACE_EXPIRY,
    });

    renderWithProviders(await UpgradePage({ searchParams: Promise.resolve({ plan: "premium" }) }));

    expect(screen.getByTestId("upgrade-form")).toBeInTheDocument();
    expect(capturedProps?.prorationPreview).toEqual({
      isDowngrade: false,
      currentPlanName: "Ultra",
      targetPlanName: "Premium",
      bonusDays: 0,
      newExpiresAt: new Date("2027-01-03T00:00:00.000Z").toISOString(),
    });
    expect(resolveCheckoutDiscount).toHaveBeenCalledOnce();
  });

  it("keeps lower-ranked target as credit downgrade (isDowngrade=true) when user is active", async () => {
    getCurrentUser.mockResolvedValue({
      id: "u1",
      tier: "ultra",
      tierExpiresAt: ACTIVE_EXPIRY,
    });

    renderWithProviders(await UpgradePage({ searchParams: Promise.resolve({ plan: "premium" }) }));

    expect(screen.getByTestId("upgrade-form")).toBeInTheDocument();
    expect(capturedProps?.prorationPreview?.isDowngrade).toBe(true);
    expect(resolveCheckoutDiscount).not.toHaveBeenCalled();
  });

  it("extends from old expiry on same-tier renewal during grace and sets renewFromExpiry + fromDate", async () => {
    getCurrentUser.mockResolvedValue({
      id: "u1",
      tier: "premium",
      tierExpiresAt: GRACE_EXPIRY,
    });

    renderWithProviders(await UpgradePage({ searchParams: Promise.resolve({ plan: "premium" }) }));

    expect(screen.getByTestId("upgrade-form")).toBeInTheDocument();
    expect(capturedProps?.prorationPreview).toEqual({
      isDowngrade: false,
      currentPlanName: "Premium",
      targetPlanName: "Premium",
      bonusDays: 0,
      newExpiresAt: new Date("2026-12-31T00:00:00.000Z").toISOString(),
      renewFromExpiry: true,
      fromDate: GRACE_EXPIRY.toISOString(),
    });
  });

  it("does not set renewFromExpiry on same-tier renewal when user is active", async () => {
    getCurrentUser.mockResolvedValue({
      id: "u1",
      tier: "premium",
      tierExpiresAt: ACTIVE_EXPIRY,
    });

    renderWithProviders(await UpgradePage({ searchParams: Promise.resolve({ plan: "premium" }) }));

    expect(capturedProps?.prorationPreview?.renewFromExpiry).toBeFalsy();
  });

  it("redirects to /pricing instead of rendering a 0-VND VietQR checkout when plan=free in grace", async () => {
    getCurrentUser.mockResolvedValue({
      id: "u1",
      tier: "ultra",
      tierExpiresAt: GRACE_EXPIRY,
    });
    redirect.mockImplementationOnce(() => {
      throw new Error("NEXT_REDIRECT");
    });

    await expect(UpgradePage({ searchParams: Promise.resolve({ plan: "free" }) })).rejects.toThrow(
      "NEXT_REDIRECT",
    );

    expect(redirect).toHaveBeenCalledWith("/pricing");
    expect(capturedProps).toBeNull();
  });
});
