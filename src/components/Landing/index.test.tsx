import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import Landing from "./index";

/** The signed-out landing hero: greeting/clock, mascot, CTA, marketing sections. */

vi.mock("./MarketingSections", () => ({ default: () => <div data-testid="marketing" /> }));
vi.mock("./MascotVideo", () => ({ default: () => <div data-testid="mascot" /> }));
vi.mock("./WeatherScene", () => ({ default: () => <div data-testid="weather" /> }));
vi.mock("@/components/Header/components/UtilityControls", () => ({
  default: () => <div data-testid="utility" />,
}));

describe("Landing", () => {
  it("renders the hero, mascot, marketing sections and a sign-in CTA (en)", () => {
    renderWithProviders(<Landing />, { locale: "en" });
    expect(screen.getByRole("link", { name: /sign in/i })).toBeInTheDocument();
    expect(screen.getByTestId("mascot")).toBeInTheDocument();
    expect(screen.getByTestId("marketing")).toBeInTheDocument();
    expect(screen.getByTestId("weather")).toBeInTheDocument();
  });

  it("localizes the CTA copy to Vietnamese", () => {
    renderWithProviders(<Landing />, { locale: "vi" });
    expect(screen.getByRole("link", { name: /đăng nhập/i })).toBeInTheDocument();
  });
});
