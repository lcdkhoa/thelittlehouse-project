import { describe, it, expect } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import AuthShell from "./AuthShell";

/**
 * The split-panel auth layout. The global site header is hidden on these routes
 * (Header/visibility.ts), so the two assertions that matter most here are that
 * the shell still offers a way HOME and a way to switch language — dropping the
 * header without replacing them would be a regression, not a redesign.
 */

describe("AuthShell", () => {
  it("renders the title, subtitle, children and footer", () => {
    renderWithProviders(
      <AuthShell title="Sign in" subtitle="Welcome back" footer={<span>Footer</span>}>
        <button>Submit</button>
      </AuthShell>,
    );
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByText("Welcome back")).toBeInTheDocument();
    expect(screen.getByText("Footer")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit" })).toBeInTheDocument();
  });

  it("omits subtitle and footer when not provided", () => {
    renderWithProviders(
      <AuthShell title="Only title">
        <span>body</span>
      </AuthShell>,
    );
    expect(screen.getByRole("heading", { name: "Only title" })).toBeInTheDocument();
    expect(screen.getByText("body")).toBeInTheDocument();
  });

  it("keeps a link home — the hidden site header can't be the only way back", () => {
    renderWithProviders(
      <AuthShell title="Sign in">
        <span>body</span>
      </AuthShell>,
    );
    const home = screen.getByRole("link", { name: "Ngôi Nhà Nhỏ" });
    expect(home).toHaveAttribute("href", "/");
  });

  it("keeps the VI/EN toggle — it lives in the header everywhere else", () => {
    renderWithProviders(
      <AuthShell title="Sign in">
        <span>body</span>
      </AuthShell>,
    );
    const group = screen.getByRole("group", { name: /language|ngôn ngữ/i });
    expect(within(group).getByRole("button", { name: "VI" })).toBeInTheDocument();
    expect(within(group).getByRole("button", { name: "EN" })).toBeInTheDocument();
  });

  it("shows the panel named by `panel`, not the default one", () => {
    renderWithProviders(
      <AuthShell panel="signup" title="Create account">
        <span>body</span>
      </AuthShell>,
      { locale: "en" },
    );
    expect(screen.getByText("Start your journey!")).toBeInTheDocument();
    expect(screen.queryByText("Welcome back!")).toBeNull();
  });

  it("falls back to the login panel when no panel is named", () => {
    renderWithProviders(
      <AuthShell title="Sign in">
        <span>body</span>
      </AuthShell>,
      { locale: "en" },
    );
    expect(screen.getByText("Welcome back!")).toBeInTheDocument();
  });
});
