import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import {
  PlayerSideRailProvider,
  usePlayerSideRail,
  type SideRailTab,
} from "./PlayerSideRailContext";

function ConsumerComponent() {
  const sideRail = usePlayerSideRail();
  if (!sideRail) return <div>no-context</div>;
  return (
    <div>
      <div data-testid="open-state">{sideRail.open ? "open" : "closed"}</div>
      <div data-testid="current-tab">{sideRail.tab}</div>
      <button type="button" onClick={() => sideRail.openTab("notes")}>
        open-notes
      </button>
      <button type="button" onClick={() => sideRail.openTab("files")}>
        open-files
      </button>
      <button type="button" onClick={() => sideRail.toggleTab("notes")}>
        toggle-notes
      </button>
      <button type="button" onClick={() => sideRail.close()}>
        close-rail
      </button>
      <button type="button" onClick={() => sideRail.setTab("hints" as SideRailTab)}>
        set-hints
      </button>
    </div>
  );
}

describe("PlayerSideRailContext", () => {
  it("returns null when used outside provider", () => {
    render(<ConsumerComponent />);
    expect(screen.getByText("no-context")).toBeInTheDocument();
  });

  it("provides default state (closed, notes tab)", () => {
    render(
      <PlayerSideRailProvider>
        <ConsumerComponent />
      </PlayerSideRailProvider>,
    );
    expect(screen.getByTestId("open-state")).toHaveTextContent("closed");
    expect(screen.getByTestId("current-tab")).toHaveTextContent("notes");
  });

  it("openTab sets tab and opens rail", async () => {
    const user = userEvent.setup();
    render(
      <PlayerSideRailProvider>
        <ConsumerComponent />
      </PlayerSideRailProvider>,
    );
    await user.click(screen.getByRole("button", { name: "open-files" }));
    expect(screen.getByTestId("open-state")).toHaveTextContent("open");
    expect(screen.getByTestId("current-tab")).toHaveTextContent("files");
  });

  it("toggleTab closes when already open on same tab, or opens target tab", async () => {
    const user = userEvent.setup();
    render(
      <PlayerSideRailProvider defaultOpen={false} defaultTab="notes">
        <ConsumerComponent />
      </PlayerSideRailProvider>,
    );
    // 1. Toggle notes when closed -> opens notes
    await user.click(screen.getByRole("button", { name: "toggle-notes" }));
    expect(screen.getByTestId("open-state")).toHaveTextContent("open");
    expect(screen.getByTestId("current-tab")).toHaveTextContent("notes");

    // 2. Toggle notes when open on notes -> closes
    await user.click(screen.getByRole("button", { name: "toggle-notes" }));
    expect(screen.getByTestId("open-state")).toHaveTextContent("closed");

    // 3. Open files, then toggle notes -> opens notes
    await user.click(screen.getByRole("button", { name: "open-files" }));
    expect(screen.getByTestId("current-tab")).toHaveTextContent("files");
    await user.click(screen.getByRole("button", { name: "toggle-notes" }));
    expect(screen.getByTestId("open-state")).toHaveTextContent("open");
    expect(screen.getByTestId("current-tab")).toHaveTextContent("notes");
  });

  it("close closes the rail", async () => {
    const user = userEvent.setup();
    render(
      <PlayerSideRailProvider defaultOpen={true}>
        <ConsumerComponent />
      </PlayerSideRailProvider>,
    );
    expect(screen.getByTestId("open-state")).toHaveTextContent("open");
    await user.click(screen.getByRole("button", { name: "close-rail" }));
    expect(screen.getByTestId("open-state")).toHaveTextContent("closed");
  });
});
