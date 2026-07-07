import { describe, expect, it, vi } from "vitest";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { renderWithProviders, screen, userEvent } from "../../../../../test/render";

/**
 * InviteAcceptanceView — the accept/decline screen a PENDING co-teacher invitee
 * sees at /teach/courses/[id]. next/navigation is mocked globally; apiClient and
 * PageContainer are mocked so the test isolates the respond behaviour.
 */

vi.mock("@/utils/api-client", () => ({ apiClient: vi.fn(() => Promise.resolve({})) }));
vi.mock("@/components/PageContainer", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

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
    expect(mockedApi).toHaveBeenCalledWith(
      "/api/teacher-invites/inv-1/respond",
      "POST",
      { action: "accept" },
    );
  });

  it("posts action=decline when the decline button is clicked", async () => {
    render();
    const buttons = screen.getAllByRole("button");
    await userEvent.click(buttons[0]); // decline
    expect(mockedApi).toHaveBeenCalledWith(
      "/api/teacher-invites/inv-1/respond",
      "POST",
      { action: "decline" },
    );
  });
});
