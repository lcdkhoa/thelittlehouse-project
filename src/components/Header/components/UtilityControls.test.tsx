import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import UtilityControls from "./UtilityControls";

/** The composed utility cluster — each item is opt-out via a boolean prop. */

vi.mock("./HeaderAuth", () => ({ default: () => <div data-testid="auth" /> }));
vi.mock("./HeaderLanguageToggle", () => ({ default: () => <div data-testid="lang" /> }));
vi.mock("./HeaderNotificationBell", () => ({ default: () => <div data-testid="bell" /> }));
vi.mock("./HeaderClockWidget", () => ({ default: () => <div data-testid="clock" /> }));

describe("UtilityControls", () => {
  it("renders every control by default", () => {
    render(<UtilityControls />);
    for (const id of ["clock", "lang", "bell", "auth"]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
  });

  it("opts each control out independently", () => {
    render(
      <UtilityControls weather={false} language={false} notifications={false} account={false} />,
    );
    for (const id of ["clock", "lang", "bell", "auth"]) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
  });

  it("keeps only the requested subset", () => {
    render(
      <UtilityControls weather={false} language={false} notifications account={false} />,
    );
    expect(screen.getByTestId("bell")).toBeInTheDocument();
    expect(screen.queryByTestId("clock")).toBeNull();
    expect(screen.queryByTestId("auth")).toBeNull();
  });

  it("applies the frosted pill styling without dropping controls", () => {
    render(<UtilityControls frosted />);
    expect(screen.getByTestId("auth")).toBeInTheDocument();
  });
});
