import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MyLearningLayout from "./layout";

const mockCookies = vi.fn();
vi.mock("next/headers", () => ({
  cookies: () => mockCookies(),
}));

vi.mock("@/components/AuthGuard", () => ({
  default: ({ children }: { children: ReactNode }) => (
    <div data-testid="auth-guard">{children}</div>
  ),
}));

const learnShellSpy = vi.fn();
vi.mock("@/components/AppShell/LearnShell", () => ({
  default: (props: { children: ReactNode; initialRail: string }) => {
    learnShellSpy(props);
    return (
      <div data-testid="learn-shell" data-initial-rail={props.initialRail}>
        {props.children}
      </div>
    );
  },
}));

describe("MyLearningLayout", () => {
  beforeEach(() => {
    learnShellSpy.mockClear();
  });

  it("passes initialRail='collapsed' when lh_rail cookie is collapsed", async () => {
    mockCookies.mockResolvedValue({
      get: (name: string) => (name === "lh_rail" ? { value: "collapsed" } : undefined),
    });

    const ui = await MyLearningLayout({
      children: <div>page</div>,
    });
    render(ui);

    expect(screen.getByTestId("learn-shell")).toHaveAttribute("data-initial-rail", "collapsed");
  });

  it("passes initialRail='expanded' when lh_rail cookie is absent", async () => {
    mockCookies.mockResolvedValue({
      get: () => undefined,
    });

    const ui = await MyLearningLayout({
      children: <div>page</div>,
    });
    render(ui);

    expect(screen.getByTestId("learn-shell")).toHaveAttribute("data-initial-rail", "expanded");
  });
});
