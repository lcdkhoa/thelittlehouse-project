import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: vi.fn() } } }));
vi.mock("@/components/AuthGuard/SessionSentinel", () => ({ default: () => null }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error("REDIRECT:" + url);
  }),
}));

import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";

import OnboardingLayout from "./layout";
import { useOnboardingNeedsConsent } from "./OnboardingConsentContext";

const mockedUser = vi.mocked(getCurrentUser);
const mockedFindUnique = vi.mocked(prisma.user.findUnique);
const mockedRedirect = vi.mocked(redirect);

function Probe() {
  return <>{String(useOnboardingNeedsConsent())}</>;
}

async function renderLayout() {
  return renderToStaticMarkup(await OnboardingLayout({ children: <Probe /> }));
}

function expectConsentQuery(id: string) {
  expect(mockedFindUnique).toHaveBeenCalledTimes(1);
  expect(mockedFindUnique).toHaveBeenCalledWith({
    where: { id },
    select: { termsAcceptedAt: true },
  });
}

describe("OnboardingLayout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("no user ⇒ redirect /login", async () => {
    mockedUser.mockResolvedValue(null as never);

    await expect(OnboardingLayout({ children: <Probe /> })).rejects.toThrow(/REDIRECT:\/login/);
    expect(mockedRedirect).toHaveBeenCalledWith("/login");
    expect(mockedFindUnique).not.toHaveBeenCalled();
  });

  it("roleChosenAt null + termsAcceptedAt null ⇒ needsConsent true", async () => {
    mockedUser.mockResolvedValue({ id: "u1", roleChosenAt: null } as never);
    mockedFindUnique.mockResolvedValue({ termsAcceptedAt: null } as never);

    await expect(renderLayout()).resolves.toBe("true");
    expectConsentQuery("u1");
    expect(mockedRedirect).not.toHaveBeenCalled();
  });

  it("roleChosenAt null + termsAcceptedAt set ⇒ false", async () => {
    mockedUser.mockResolvedValue({ id: "u2", roleChosenAt: null } as never);
    mockedFindUnique.mockResolvedValue({
      termsAcceptedAt: new Date("2025-01-01T00:00:00Z"),
    } as never);

    await expect(renderLayout()).resolves.toBe("false");
    expectConsentQuery("u2");
    expect(mockedRedirect).not.toHaveBeenCalled();
  });

  it("roleChosenAt set + termsAcceptedAt null (legacy) ⇒ false", async () => {
    mockedUser.mockResolvedValue({
      id: "u3",
      roleChosenAt: new Date("2025-01-01T00:00:00Z"),
    } as never);
    mockedFindUnique.mockResolvedValue({ termsAcceptedAt: null } as never);

    await expect(renderLayout()).resolves.toBe("false");
    expectConsentQuery("u3");
    expect(mockedRedirect).not.toHaveBeenCalled();
  });

  it("does not block or redirect a user with forcePasswordChange + needsConsent", async () => {
    mockedUser.mockResolvedValue({
      id: "u4",
      roleChosenAt: null,
      forcePasswordChange: true,
    } as never);
    mockedFindUnique.mockResolvedValue({ termsAcceptedAt: null } as never);

    await expect(renderLayout()).resolves.toBe("true");
    expect(mockedRedirect).not.toHaveBeenCalled();
  });
});
