import { describe, expect, it, vi } from "vitest";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../../test/render";

/**
 * InviteAcceptanceView — the accept/decline screen a PENDING co-teacher invitee
 * sees at /teach/courses/[id]. next/navigation is mocked globally; apiClient is
 * mocked so the test isolates the respond behaviour.
 */

vi.mock("@/utils/api-client", () => ({ apiClient: vi.fn(() => Promise.resolve({})) }));

import InviteAcceptanceView from "./InviteAcceptanceView";
import { apiClient } from "@/utils/api-client";

const mockedApi = vi.mocked(apiClient);

function render() {
  return renderWithProviders(
    <SnackbarProvider>
      <InviteAcceptanceView inviteId="inv-1" courseTitle="Khóa A" />
    </SnackbarProvider>,
  );
}

describe("<InviteAcceptanceView />", () => {
  it("renders decline + accept actions", () => {
    render();
    // decline is rendered first (outlined), accept second (contained).
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });

  it("posts action=accept when the accept button is clicked", async () => {
    render();
    const buttons = screen.getAllByRole("button");
    await userEvent.click(buttons[1]); // accept
    expect(mockedApi).toHaveBeenCalledWith("/api/teacher-invites/inv-1/respond", "POST", {
      action: "accept",
    });
  });

  it("posts action=decline when the decline button is clicked", async () => {
    render();
    const buttons = screen.getAllByRole("button");
    await userEvent.click(buttons[0]); // decline
    expect(mockedApi).toHaveBeenCalledWith("/api/teacher-invites/inv-1/respond", "POST", {
      action: "decline",
    });
  });
  // D-347/D5 (and the D9 pattern): Accept and Decline share one flag, so both
  // must be checked — the clicked one spins, the other stays clean.
  it("spins only the button that was clicked, never its neighbour", async () => {
    let release!: () => void;
    mockedApi.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({});
        }),
    );
    render();
    const [decline, accept] = screen.getAllByRole("button");
    await userEvent.click(decline);

    await waitFor(() => expect(decline.querySelector(".MuiCircularProgress-root")).not.toBeNull());
    expect(accept.querySelector(".MuiCircularProgress-root")).toBeNull();
    expect(accept).toBeDisabled();
    release();
  });

  it("spins Accept — not Decline — when Accept is the clicked action", async () => {
    let release!: () => void;
    mockedApi.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({});
        }),
    );
    render();
    const [decline, accept] = screen.getAllByRole("button");
    await userEvent.click(accept);

    await waitFor(() => expect(accept.querySelector(".MuiCircularProgress-root")).not.toBeNull());
    expect(decline.querySelector(".MuiCircularProgress-root")).toBeNull();
    release();
  });

  it("wraps the screen in a single ModernAppPage main (form variant) with an h1 title", () => {
    const { container } = render();
    const mains = container.querySelectorAll("main");
    expect(mains).toHaveLength(1);
    expect(mains[0]).toHaveAttribute("data-app-page", "form");
    const h1 = mains[0].querySelector("h1");
    expect(h1).toHaveTextContent("Co-teaching Invitation");
  });
});
