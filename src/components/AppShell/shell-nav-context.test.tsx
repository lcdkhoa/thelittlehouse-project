import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ShellNavProvider, useShellActiveLabelKey } from "./shell-nav-context";

function ActiveLabelProbe() {
  const key = useShellActiveLabelKey();
  return <span data-testid="active-label">{key ?? "null"}</span>;
}

describe("shell-nav-context", () => {
  it("exposes the active rail label inside the provider", () => {
    render(
      <ShellNavProvider activeLabelKey="teach.nav.today">
        <ActiveLabelProbe />
      </ShellNavProvider>,
    );
    expect(screen.getByTestId("active-label")).toHaveTextContent("teach.nav.today");
  });

  it("returns null outside the provider", () => {
    render(<ActiveLabelProbe />);
    expect(screen.getByTestId("active-label")).toHaveTextContent("null");
  });
});
