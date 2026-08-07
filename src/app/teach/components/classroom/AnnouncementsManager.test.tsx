import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import AnnouncementsManager from "./AnnouncementsManager";

const flags = vi.hoisted(() => ({ emailAllowed: true }));
vi.mock("@/contexts/EntitlementContext", () => ({
  useFeature: (key: string) => ({
    allowed: key === "announcement_email" ? flags.emailAllowed : true,
    requiredPlan: null,
  }),
}));

const apiClientMock = vi.hoisted(() => vi.fn());
vi.mock("@/utils/api-client", () => ({
  apiClient: (...args: unknown[]) => apiClientMock(...args),
}));

vi.mock("@/components/ModernDateTimePicker", () => ({
  default: ({
    label,
    value,
    onChange,
  }: {
    label?: string;
    value?: Date | null;
    onChange?: (v: Date | null) => void;
  }) => (
    <input
      aria-label={typeof label === "string" ? label : "publishAt"}
      value={value ? value.toISOString() : ""}
      onChange={(e) => onChange?.(e.target.value ? new Date(e.target.value) : null)}
    />
  ),
}));

const ANN = {
  id: "a1",
  title: "Welcome!",
  body: "Glad to have you.",
  ctaUrl: null,
  publishAt: "2026-01-01T00:00:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
};

const CLS_ACTIVE = {
  id: "cls1",
  kind: "MANAGED" as const,
  status: "ACTIVE" as const,
  title: "Morning class",
  seatCount: 3,
};

const CLS_ENDED = {
  id: "cls2",
  kind: "MANAGED" as const,
  status: "ENDED" as const,
  title: "Ended class",
  seatCount: 0,
};

const CLS_OPEN = {
  id: "cls-open",
  kind: "OPEN" as const,
  status: "ACTIVE" as const,
  title: "Self-paced",
  seatCount: 0,
};

function payload(
  overrides: Partial<{
    items: (typeof ANN)[];
    canAnnounce: boolean;
    classes: Array<typeof CLS_ACTIVE | typeof CLS_ENDED | typeof CLS_OPEN>;
  }> = {},
) {
  return {
    items: [ANN],
    canAnnounce: true,
    classes: [CLS_ACTIVE],
    ...overrides,
  };
}

function renderPanel() {
  return renderWithProviders(
    <SnackbarProvider>
      <AnnouncementsManager courseId="c1" />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

beforeEach(() => {
  flags.emailAllowed = true;
  apiClientMock.mockReset();
  apiClientMock.mockResolvedValue(payload());
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("AnnouncementsManager", () => {
  it("loads and renders announcement history", async () => {
    renderPanel();
    expect(await screen.findByText("Welcome!")).toBeInTheDocument();
    expect(apiClientMock).toHaveBeenCalledWith("/api/courses/c1/announcements");
  });

  it("shows an empty state when there is no history", async () => {
    apiClientMock.mockResolvedValueOnce(payload({ items: [] }));
    renderPanel();
    expect(await screen.findByText("No announcements yet.")).toBeInTheDocument();
  });

  it("posts an announcement via POST /api/courses/[id]/announcements", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Welcome!");

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "New update" } });
    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "Please check the new module." },
    });

    const sendBtn = screen.getByRole("button", { name: "Post announcement" });
    await user.click(sendBtn);

    await waitFor(() => {
      expect(apiClientMock).toHaveBeenCalledWith(
        "/api/courses/c1/announcements",
        "POST",
        expect.objectContaining({ title: "New update", body: "Please check the new module." }),
      );
    });
  });

  // D-347/D5: sending an announcement can fan out emails — it only greyed out.
  it("spins the send button while the announcement POST is in flight", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Welcome!");
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "New update" } });
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Body text" } });

    let release!: () => void;
    apiClientMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({});
        }),
    );
    const sendBtn = screen.getByRole("button", { name: "Post announcement" });
    await user.click(sendBtn);

    await waitFor(() => expect(sendBtn.querySelector(".MuiCircularProgress-root")).not.toBeNull());
    release();
  });

  it("disables the send button until title and body are filled", async () => {
    renderPanel();
    await screen.findByText("Welcome!");
    expect(screen.getByRole("button", { name: "Post announcement" })).toBeDisabled();
  });

  it("locks the also-email checkbox when announcement_email is not entitled", async () => {
    flags.emailAllowed = false;
    renderPanel();
    await screen.findByText("Welcome!");
    expect(screen.getByRole("checkbox")).toBeDisabled();
  });

  it("enables the also-email checkbox when announcement_email is entitled", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Welcome!");
    const checkbox = screen.getByRole("checkbox");
    expect(checkbox).toBeEnabled();
    await user.click(checkbox);
    expect(checkbox).toBeChecked();
  });

  it("sends sendEmail=false when the also-email checkbox is unchecked", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Welcome!");
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "T" } });
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "B" } });
    await user.click(screen.getByRole("button", { name: "Post announcement" }));

    await waitFor(() => {
      expect(apiClientMock).toHaveBeenCalledWith(
        "/api/courses/c1/announcements",
        "POST",
        expect.objectContaining({ sendEmail: false }),
      );
    });
  });

  it("shows a request-failed error when posting fails", async () => {
    apiClientMock.mockResolvedValueOnce(payload({ items: [] }));
    apiClientMock.mockRejectedValueOnce(new Error(""));
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("No announcements yet.");
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "T" } });
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "B" } });
    await user.click(screen.getByRole("button", { name: "Post announcement" }));
    expect(await screen.findByText("Request failed.")).toBeInTheDocument();
  });

  // --- C1: new API contract (items/canAnnounce/classes + classId on POST) ---

  it("still shows announcement title in history after load (no crash on new payload shape)", async () => {
    renderPanel();
    expect(await screen.findByText("Welcome!")).toBeInTheDocument();
    expect(screen.getByText("Glad to have you.")).toBeInTheDocument();
  });

  it("includes classId in the POST body when posting", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Welcome!");
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "T" } });
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "B" } });
    await user.click(screen.getByRole("button", { name: "Post announcement" }));

    await waitFor(() => {
      expect(apiClientMock).toHaveBeenCalledWith(
        "/api/courses/c1/announcements",
        "POST",
        expect.objectContaining({ classId: "cls1" }),
      );
    });
  });

  it("disables Post and shows noManagedClass when canAnnounce is false", async () => {
    apiClientMock.mockResolvedValueOnce(payload({ items: [], canAnnounce: false, classes: [] }));
    renderPanel();
    expect(
      await screen.findByText(
        "This course has no class yet. Self-paced learners don't receive class announcements — create a class first.",
      ),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "T" } });
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "B" } });
    expect(screen.getByRole("button", { name: "Post announcement" })).toBeDisabled();
  });

  it("lists only MANAGED classes and defaults to the ACTIVE one", async () => {
    const user = userEvent.setup();
    apiClientMock.mockResolvedValueOnce(
      payload({
        classes: [CLS_ENDED, CLS_OPEN, CLS_ACTIVE],
      }),
    );
    renderPanel();
    await screen.findByText("Welcome!");

    // Open the class Select and assert options.
    const select = screen.getByLabelText("Send to class");
    await user.click(select);

    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getByText("Morning class")).toBeInTheDocument();
    expect(within(listbox).getByText(/Ended class/)).toBeInTheDocument();
    expect(within(listbox).queryByText("Self-paced")).not.toBeInTheDocument();

    // Default selection is the ACTIVE managed class.
    expect(select).toHaveTextContent("Morning class");
  });
});
