import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../test/prisma-mock";

const mocks = vi.hoisted(() => ({
  enforceRateLimit: vi.fn(),
  headers: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/rate-limit", async () => {
  const actual = await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit");
  return { ...actual, enforceRateLimit: mocks.enforceRateLimit };
});
vi.mock("@/i18n/server", async () => {
  const { en } = await import("@/i18n/messages/en");
  const lookup = (key: string): string => {
    const parts = key.split(".");
    let cur: unknown = en;
    for (const p of parts) {
      if (cur && typeof cur === "object" && p in cur) {
        cur = (cur as Record<string, unknown>)[p];
      } else {
        return key;
      }
    }
    return typeof cur === "string" ? cur : key;
  };
  return {
    getLocale: vi.fn().mockResolvedValue("en"),
    getT: vi.fn().mockResolvedValue(lookup),
  };
});
vi.mock("@/components/ModernBreadcrumb", () => ({
  default: () => <nav data-testid="breadcrumb" />,
}));

import VerifyPage from "./page";
import { RateLimitError } from "@/lib/rate-limit";

const params = Promise.resolve({ code: "LH-1234-5678" });

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mocks.headers.mockResolvedValue(new Headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" }));
  mocks.enforceRateLimit.mockResolvedValue(undefined);
});

describe("VerifyPage (/verify/[code])", () => {
  it("renders rate-limited message without querying DB when enforceRateLimit throws RateLimitError", async () => {
    mocks.enforceRateLimit.mockRejectedValue(new RateLimitError(45));

    const element = await VerifyPage({ params });
    render(element);

    expect(screen.getByText("Too many checks")).toBeInTheDocument();
    expect(screen.getByText("Wait a minute, then try again.")).toBeInTheDocument();
    expect(mocks.enforceRateLimit).toHaveBeenCalledWith("verify-cert:203.0.113.9", {
      name: "verify-cert",
      limit: 60,
      windowSec: 60,
    });
    expect(prismaMock.certificate.findUnique).not.toHaveBeenCalled();
  });

  it("rethrows non-RateLimitError errors from enforceRateLimit", async () => {
    mocks.enforceRateLimit.mockRejectedValue(new Error("redis down"));

    await expect(VerifyPage({ params })).rejects.toThrow("redis down");
    expect(prismaMock.certificate.findUnique).not.toHaveBeenCalled();
  });

  it("renders not-found when certificate is missing", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue(null);

    const element = await VerifyPage({ params });
    render(element);

    expect(screen.getByText("Certificate not found")).toBeInTheDocument();
    expect(screen.getByText("No certificate matches this code.")).toBeInTheDocument();
  });

  it("renders revoked certificate state", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue({
      studentName: "Alice",
      courseTitle: "Math 101",
      issuerName: "School",
      issuedAt: new Date("2026-01-15T00:00:00.000Z"),
      revoked: true,
    });

    const element = await VerifyPage({ params });
    render(element);

    expect(screen.getByText("Revoked")).toBeInTheDocument();
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("Math 101")).toBeInTheDocument();
  });

  it("renders valid certificate state", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue({
      studentName: "Alice",
      courseTitle: "Math 101",
      issuerName: "School",
      issuedAt: new Date("2026-01-15T00:00:00.000Z"),
      revoked: false,
    });

    const element = await VerifyPage({ params });
    render(element);

    expect(screen.getByText("Valid")).toBeInTheDocument();
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("Math 101")).toBeInTheDocument();
  });
});
