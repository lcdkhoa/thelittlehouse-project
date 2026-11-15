import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TeachLayout from "./layout";

const mockCookies = vi.fn();
vi.mock("next/headers", () => ({
  cookies: () => mockCookies(),
}));

vi.mock("@/components/AuthGuard", () => ({
  default: ({ children }: { children: ReactNode }) => (
    <div data-testid="auth-guard">{children}</div>
  ),
}));

const teachShellSpy = vi.fn();
vi.mock("@/components/AppShell/TeachShell", () => ({
  default: (props: { children: ReactNode; crumbs: ReactNode; initialRail: string }) => {
    teachShellSpy(props);
    return (
      <div data-testid="teach-shell" data-initial-rail={props.initialRail}>
        {props.crumbs}
        {props.children}
      </div>
    );
  },
}));

describe("TeachLayout", () => {
  beforeEach(() => {
    teachShellSpy.mockClear();
  });

  it("passes initialRail='collapsed' when lh_rail cookie is collapsed", async () => {
    mockCookies.mockResolvedValue({
      get: (name: string) => (name === "lh_rail" ? { value: "collapsed" } : undefined),
    });

    const ui = await TeachLayout({
      children: <div>page</div>,
      crumbs: <span>crumbs</span>,
    });
    render(ui);

    expect(screen.getByTestId("teach-shell")).toHaveAttribute("data-initial-rail", "collapsed");
  });

  it("passes initialRail='expanded' when lh_rail cookie is absent", async () => {
    mockCookies.mockResolvedValue({
      get: () => undefined,
    });

    const ui = await TeachLayout({
      children: <div>page</div>,
      crumbs: <span>crumbs</span>,
    });
    render(ui);

    expect(screen.getByTestId("teach-shell")).toHaveAttribute("data-initial-rail", "expanded");
  });
});
