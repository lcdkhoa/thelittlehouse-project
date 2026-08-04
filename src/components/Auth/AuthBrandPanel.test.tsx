import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import AuthBrandPanel from "./AuthBrandPanel";
import { AUTH_PANELS } from "./authPanels";

/** The decorative left half: per-page mascot clip + tagline. */

const clipSrc = () => document.querySelector("source")?.getAttribute("src");

describe("AuthBrandPanel", () => {
  it("plays the clip named for the page, not the shared default", () => {
    renderWithProviders(<AuthBrandPanel panel="signup" />);
    expect(clipSrc()).toBe(AUTH_PANELS.signup.clip);
  });

  it("gives each page a different clip — that's the whole point of the map", () => {
    const { unmount } = renderWithProviders(<AuthBrandPanel panel="login" />);
    const login = clipSrc();
    unmount();
    renderWithProviders(<AuthBrandPanel panel="onboarding" />);
    expect(clipSrc()).not.toBe(login);
  });

  it("interpolates the brand name into the description (no hardcoded brand)", () => {
    renderWithProviders(<AuthBrandPanel panel="login" />, { locale: "en" });
    expect(screen.getByText(/Ngôi Nhà Nhỏ/)).toBeInTheDocument();
    // The raw placeholder must never reach the screen.
    expect(screen.queryByText(/\{site\}/)).toBeNull();
  });

  it("is hidden from assistive tech — it duplicates nothing the form says", () => {
    const { container } = renderWithProviders(<AuthBrandPanel panel="login" />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it("renders the login panel when asked for a key that isn't in the map", () => {
    renderWithProviders(
      // Deliberately off-contract: a stale/typo'd key must degrade, not crash.
      <AuthBrandPanel panel={"nope" as never} />,
      { locale: "en" },
    );
    expect(screen.getByText("Welcome back!")).toBeInTheDocument();
  });
});
