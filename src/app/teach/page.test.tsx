import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import type { SubscriptionStatus } from "@/lib/subscription";

const redirectMock = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/teach",
  useSearchParams: () => new URLSearchParams(),
}));

const getCurrentUserMock = vi.fn(async () => ({ id: "t1", role: "teacher" }));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: () => getCurrentUserMock(),
}));

const getRequestBrandMock = vi.fn(async () => ({ flags: { billing: true } }));
vi.mock("@/brands/server", () => ({
  getRequestBrand: () => getRequestBrandMock(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    course: {
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
    },
    enrollment: {
      count: vi.fn(async () => 0),
    },
    category: {
      findMany: vi.fn(async () => []),
    },
  },
}));

vi.mock("@/i18n/server", () => ({
  getT: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/teacher-today", () => ({
  getTeacherToday: vi.fn(async () => ({
    hasCourses: false,
    toGrade: { total: 0, lessons: [], firstTarget: null },
    returned: 0,
    overdue: 0,
    integrity: 0,
    live: [],
  })),
}));

const getSubscriptionStatusMock = vi.fn<() => Promise<SubscriptionStatus>>(async () => ({
  phase: "free",
  tier: "free",
  expiresAt: null,
  graceEndsAt: null,
  expiringSoon: false,
  renewUrl: null,
}));
vi.mock("@/lib/subscription", () => ({
  getSubscriptionStatus: (...args: unknown[]) => getSubscriptionStatusMock(...(args as [])),
}));

vi.mock("./components/today/TeacherToday", () => ({
  default: ({ subscription }: { subscription?: SubscriptionStatus | null }) => (
    <div data-testid="teacher-today">
      {subscription?.phase === "grace" ? `grace-banner:${subscription.renewUrl}` : null}
    </div>
  ),
}));

import TeachPage from "./page";

describe("TeachPage redirect", () => {
  it("redirects to /teach/courses when searchParams contains 'q'", async () => {
    redirectMock.mockClear();
    await TeachPage({ searchParams: Promise.resolve({ q: "math" }) });
    expect(redirectMock).toHaveBeenCalledWith("/teach/courses?q=math");
  });

  it("redirects to /teach/courses when searchParams contains 'visibility'", async () => {
    redirectMock.mockClear();
    await TeachPage({ searchParams: Promise.resolve({ visibility: "PUBLIC" }) });
    expect(redirectMock).toHaveBeenCalledWith("/teach/courses?visibility=PUBLIC");
  });

  it("redirects to /teach/courses when searchParams contains 'level'", async () => {
    redirectMock.mockClear();
    await TeachPage({ searchParams: Promise.resolve({ level: "BEGINNER" }) });
    expect(redirectMock).toHaveBeenCalledWith("/teach/courses?level=BEGINNER");
  });

  it("redirects to /teach/courses when searchParams contains 'category'", async () => {
    redirectMock.mockClear();
    await TeachPage({ searchParams: Promise.resolve({ category: "cat1" }) });
    expect(redirectMock).toHaveBeenCalledWith("/teach/courses?category=cat1");
  });

  it("redirects to /teach/courses when searchParams contains 'page'", async () => {
    redirectMock.mockClear();
    await TeachPage({ searchParams: Promise.resolve({ page: "3" }) });
    expect(redirectMock).toHaveBeenCalledWith("/teach/courses?page=3");
  });

  it("preserves multiple query parameters on redirect", async () => {
    redirectMock.mockClear();
    await TeachPage({ searchParams: Promise.resolve({ q: "math", level: "BEGINNER", page: "2" }) });
    expect(redirectMock).toHaveBeenCalledWith("/teach/courses?q=math&level=BEGINNER&page=2");
  });

  it("does not redirect when searchParams has no legacy filter keys", async () => {
    redirectMock.mockClear();
    await TeachPage({ searchParams: Promise.resolve({}) });
    expect(redirectMock).not.toHaveBeenCalled();
  });
  it("passes consistent now to both getTeacherToday and TeacherToday", async () => {
    const { getTeacherToday } = await import("@/lib/teacher-today");
    vi.mocked(getTeacherToday).mockClear();
    const res = await TeachPage({ searchParams: Promise.resolve({}) });
    expect(getTeacherToday).toHaveBeenCalledWith(
      expect.objectContaining({ id: "t1" }),
      expect.any(Date),
    );
    const passedNow = vi.mocked(getTeacherToday).mock.calls[0][1];
    expect(res?.props?.now).toBe(passedNow);
  });
  it("preserves repeating query parameters using params.append", async () => {
    redirectMock.mockClear();
    await TeachPage({
      searchParams: Promise.resolve({
        q: ["math", "algebra"] as unknown as string,
        page: "2",
      }),
    });
    expect(redirectMock).toHaveBeenCalledWith("/teach/courses?q=math&q=algebra&page=2");
  });

  it("generateMetadata resolves title with teach.nav.today key", async () => {
    const { generateMetadata } = await import("./page");
    const meta = await generateMetadata();
    expect(meta.title).toBe("teach.nav.today");
  });

  it("delegates ModernAppPage rendering to TeacherToday without wrapping", async () => {
    const res = await TeachPage({ searchParams: Promise.resolve({}) });
    const { container } = renderWithProviders(<>{res}</>);
    expect(container.querySelector('[data-testid="teacher-today"]')).toBeInTheDocument();
  });

  it("passes grace subscription status from getSubscriptionStatus into TeacherToday", async () => {
    getSubscriptionStatusMock.mockResolvedValueOnce({
      phase: "grace",
      tier: "premium",
      expiresAt: "2026-12-01T00:00:00.000Z",
      graceEndsAt: "2026-12-08T00:00:00.000Z",
      expiringSoon: false,
      renewUrl: "/upgrade?plan=premium&interval=YEAR",
    });

    const res = await TeachPage({ searchParams: Promise.resolve({}) });
    renderWithProviders(<>{res}</>);

    expect(screen.getByTestId("teacher-today")).toHaveTextContent(
      "grace-banner:/upgrade?plan=premium&interval=YEAR",
    );
  });

  it("skips getSubscriptionStatus and hides banner for admin users", async () => {
    getCurrentUserMock.mockResolvedValueOnce({ id: "a1", role: "admin" });
    getSubscriptionStatusMock.mockClear();
    getSubscriptionStatusMock.mockResolvedValueOnce({
      phase: "grace",
      tier: "ultra",
      expiresAt: "2026-12-01T00:00:00.000Z",
      graceEndsAt: "2026-12-08T00:00:00.000Z",
      expiringSoon: false,
      renewUrl: "/upgrade?plan=ultra&interval=MONTH",
    });

    const res = await TeachPage({ searchParams: Promise.resolve({}) });
    renderWithProviders(<>{res}</>);

    expect(getSubscriptionStatusMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("teacher-today")).toBeEmptyDOMElement();
  });

  it("skips getSubscriptionStatus and hides banner when brand billing flag is false", async () => {
    getRequestBrandMock.mockResolvedValueOnce({ flags: { billing: false } });
    getSubscriptionStatusMock.mockClear();
    getSubscriptionStatusMock.mockResolvedValueOnce({
      phase: "grace",
      tier: "premium",
      expiresAt: "2026-12-01T00:00:00.000Z",
      graceEndsAt: "2026-12-08T00:00:00.000Z",
      expiringSoon: false,
      renewUrl: "/upgrade?plan=premium&interval=MONTH",
    });

    const res = await TeachPage({ searchParams: Promise.resolve({}) });
    renderWithProviders(<>{res}</>);

    expect(getSubscriptionStatusMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("teacher-today")).toBeEmptyDOMElement();
  });
});
