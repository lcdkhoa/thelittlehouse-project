import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import LearnLayout from "./layout";

// AuthGuard is the sign-in gate; a distinctive sentinel lets us assert which
// branch the layout took without pulling in the real (server-only) guard.
vi.mock("@/components/AuthGuard", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>GUARD:{children}</div>,
}));

describe("LearnLayout", () => {
  it("renders AuthGuard wrapping children", async () => {
    const ui = await LearnLayout({
      children: <div>PLAYER</div>,
    });
    render(ui);
    expect(screen.getByText("GUARD:")).toBeInTheDocument();
    expect(screen.getByText("PLAYER")).toBeInTheDocument();
  });
});
