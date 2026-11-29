import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock("./ForcedPasswordForm", () => ({
  default: ({ next }: { next: string | null }) => (
    <div data-testid="forced-password-form" data-next={JSON.stringify(next)} />
  ),
}));

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import OnboardingPasswordPage from "./page";

const mockedGetCurrentUser = vi.mocked(getCurrentUser);
const mockedRedirect = vi.mocked(redirect);

describe("OnboardingPasswordPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects unauthenticated visitors to /login", async () => {
    mockedGetCurrentUser.mockResolvedValue(null);

    await expect(OnboardingPasswordPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "REDIRECT:/login",
    );
    expect(mockedRedirect).toHaveBeenCalledWith("/login");
  });

  it("redirects signed-in users without forcePasswordChange to HOME ('/')", async () => {
    mockedGetCurrentUser.mockResolvedValue({
      id: "u1",
      role: "student",
      forcePasswordChange: false,
    } as never);

    await expect(
      OnboardingPasswordPage({ searchParams: Promise.resolve({ next: "/teach" }) }),
    ).rejects.toThrow("REDIRECT:/");
    expect(mockedRedirect).toHaveBeenCalledWith("/");
  });

  it.each([
    { raw: "/teach", expected: "/teach" },
    { raw: "https://evil.example", expected: null },
    { raw: ["/a", "/b"], expected: "/b" },
  ])(
    "renders ForcedPasswordForm when forcePasswordChange=true with sanitized next ($raw -> $expected)",
    async ({ raw, expected }) => {
      mockedGetCurrentUser.mockResolvedValue({
        id: "u1",
        role: "teacher",
        forcePasswordChange: true,
      } as never);

      const jsx = await OnboardingPasswordPage({
        searchParams: Promise.resolve({ next: raw }),
      });
      render(jsx);

      expect(mockedRedirect).not.toHaveBeenCalled();
      const form = screen.getByTestId("forced-password-form");
      expect(form).toHaveAttribute("data-next", JSON.stringify(expected));
    },
  );
});
