import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import AddStudentsDialog from "./AddStudentsDialog";

const openUpgrade = vi.fn();
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade }),
}));
vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return { ...actual, useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) };
});

const fetchMock = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
    if (url.endsWith("/invites")) {
      return Response.json({
        success: true,
        data: [{ id: "i1", email: "new@x.com", status: "PENDING", createdAt: "2026-10-01" }],
      });
    }
    if (init?.method === "POST") {
      return Response.json(
        { success: false, code: "FEATURE_LOCKED", limit: 30, current: 30 },
        { status: 403 },
      );
    }
    return Response.json({ success: true, data: {} });
  });
  vi.stubGlobal("fetch", fetchMock);
});

const learners = [
  { id: "u1", name: "Ann", email: "a@x.com", image: null },
  { id: "u2", name: "Bob", email: "b@x.com", image: null },
];

function renderDialog(seatsRemaining = 5) {
  return renderWithProviders(
    <SnackbarProvider>
      <AddStudentsDialog classId="cls-m" learners={learners} seatsRemaining={seatsRemaining} />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

describe("AddStudentsDialog", () => {
  it("is closed until the button is pressed, then shows seats left and the self-paced list", async () => {
    const user = userEvent.setup();
    renderDialog(5);
    expect(screen.queryByText("5 seats left")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add learners" }));
    expect(await screen.findByText("5 seats left")).toBeInTheDocument();
    expect(screen.getByText("Ann")).toBeInTheDocument();
  });

  it("switches to the email form and to the pending invites (fetched only when that tab opens)", async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(screen.getByRole("button", { name: "Add learners" }));
    await user.click(await screen.findByRole("button", { name: "Invite by email" }));
    expect(screen.getByRole("textbox")).toBeInTheDocument();
    expect(screen.queryByText("Ann")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith("/api/classes/cls-m/invites");

    await user.click(screen.getByRole("button", { name: "Pending invites" }));
    expect(await screen.findByText("new@x.com")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/classes/cls-m/invites");
  });

  it("when the plan is out of seats the upgrade action is still reachable inside the dialog", async () => {
    const user = userEvent.setup();
    renderDialog(5);
    await user.click(screen.getByRole("button", { name: "Add learners" }));
    await user.click(await screen.findByRole("checkbox", { name: "Select all" }));
    await user.click(screen.getByRole("button", { name: /Admit to class \(2\)/i }));
    await user.click(await screen.findByRole("button", { name: "Upgrade" }));
    expect(openUpgrade).toHaveBeenCalled();
  });

  it("closes with the Close button", async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(screen.getByRole("button", { name: "Add learners" }));
    await user.click(await screen.findByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByText("5 seats left")).not.toBeInTheDocument());
  });
});
