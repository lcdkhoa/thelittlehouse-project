import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import LearningLandingPage, { generateMetadata } from "./page";
import { getCurrentUser, type AuthUser } from "@/lib/auth";
import { redirect } from "next/navigation";

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock("@/lib/landing-data", () => ({
  getLandingData: vi.fn().mockResolvedValue({
    featured: [],
    plans: [],
    stats: {},
  }),
}));

vi.mock("@/lib/site-url", () => ({
  siteBaseUrl: vi.fn().mockReturnValue("https://app.ngoinhanho.com.vn"),
}));

vi.mock("@/i18n/server", () => ({
  getT: vi.fn().mockResolvedValue((key: string) => `trans:${key}`),
}));

vi.mock("@/components/Landing", () => ({
  default: vi.fn((props: Record<string, unknown>) => (
    <div data-testid="landing" data-props={JSON.stringify(props)}>
      Landing Student
    </div>
  )),
}));

describe("/learning page (D-444)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("generateMetadata resolves title, description, and canonical", async () => {
    const meta = await generateMetadata();

    expect(meta.title).toBe("trans:landing.meta.learning.title");
    expect(meta.description).toBe("trans:landing.meta.learning.description");
    expect(meta.alternates?.canonical).toBe("https://app.ngoinhanho.com.vn/learning");
  });

  it("renders Landing with lane='student' and viewerRole=null when anonymous, no redirect", async () => {
    vi.mocked(getCurrentUser).mockResolvedValueOnce(null);

    const jsx = await LearningLandingPage();
    render(jsx);

    expect(redirect).not.toHaveBeenCalled();
    const landingEl = screen.getByTestId("landing");
    expect(landingEl).toBeInTheDocument();
    expect(JSON.parse(landingEl.getAttribute("data-props") || "{}")).toMatchObject({
      lane: "student",
      viewerRole: null,
    });
  });

  it("renders Landing with lane='student' and viewerRole for signed-in user without redirect", async () => {
    vi.mocked(getCurrentUser).mockResolvedValueOnce({
      id: "u-student",
      role: "student",
      email: "s@test.dev",
    } as unknown as AuthUser);

    const jsx = await LearningLandingPage();
    render(jsx);

    expect(redirect).not.toHaveBeenCalled();
    const landingEl = screen.getByTestId("landing");
    expect(landingEl).toBeInTheDocument();
    expect(JSON.parse(landingEl.getAttribute("data-props") || "{}")).toMatchObject({
      lane: "student",
      viewerRole: "student",
    });
  });
});
