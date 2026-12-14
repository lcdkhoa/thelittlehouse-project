import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import LiveSessionsPanel from "./LiveSessionsPanel";

// Extra branch coverage for LiveSessionsPanel: status derivation (upcoming/past),
// join-button visibility by role/status/url, PATCH (edit) save, error-message
// fallbacks, duration/note field edge cases, and delete failure.

// The panel gates live_sessions on the course OWNER's tier (D-219).
const flags = vi.hoisted(() => ({ canCreate: true }));
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: (key: string) => (key === "live_sessions" ? flags.canCreate : false),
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
    disabled,
  }: {
    label?: string;
    value?: Date | null;
    onChange?: (v: Date | null) => void;
    disabled?: boolean;
  }) => (
    <input
      aria-label={typeof label === "string" ? label : "startsAt"}
      disabled={disabled}
      value={value && !isNaN(value.getTime()) ? value.toISOString() : ""}
      onChange={(e) => {
        const d = e.target.value ? new Date(e.target.value) : null;
        onChange?.(d && !isNaN(d.getTime()) ? d : null);
      }}
    />
  ),
}));

function renderPanel(props: Partial<Parameters<typeof LiveSessionsPanel>[0]> = {}) {
  return renderWithProviders(
    <SnackbarProvider>
      <LiveSessionsPanel courseId="c1" isTeacher {...props} />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

const UPCOMING = {
  id: "up1",
  title: "Future workshop",
  url: "https://zoom.us/j/up",
  note: null,
  startsAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
  durationMinutes: 60,
  createdAt: "2026-01-01T00:00:00.000Z",
};

const PAST = {
  id: "past1",
  title: "Past workshop",
  url: null,
  note: null,
  startsAt: new Date(Date.now() - 24 * 3600_000).toISOString(),
  durationMinutes: 60,
  createdAt: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  flags.canCreate = true;
  apiClientMock.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("LiveSessionsPanel — status derivation & join button", () => {
  it("labels a far-future session 'upcoming' and a session past its window 'past'", async () => {
    apiClientMock.mockResolvedValueOnce([UPCOMING, PAST]);
    renderPanel();
    await screen.findByText("Future workshop");
    expect(screen.getByText("Upcoming").closest("[data-tone]")).toHaveAttribute(
      "data-tone",
      "info",
    );
    expect(screen.getByText("Past").closest("[data-tone]")).toHaveAttribute("data-tone", "neutral");
  });

  it("hides the join button for a non-teacher when the session isn't joinable yet", async () => {
    apiClientMock.mockResolvedValueOnce([UPCOMING]);
    renderPanel({ isTeacher: false });
    await screen.findByText("Future workshop");
    expect(screen.queryByRole("link", { name: "Join" })).not.toBeInTheDocument();
  });

  it("still shows the join link to a teacher for an upcoming (not-yet-joinable) session", async () => {
    apiClientMock.mockResolvedValueOnce([UPCOMING]);
    renderPanel({ isTeacher: true });
    await screen.findByText("Future workshop");
    expect(screen.getByRole("link", { name: "Join" })).toBeInTheDocument();
  });

  it("hides the join button entirely when the session has no url, even for a teacher", async () => {
    apiClientMock.mockResolvedValueOnce([PAST]);
    renderPanel({ isTeacher: true });
    await screen.findByText("Past workshop");
    expect(screen.queryByRole("link", { name: "Join" })).not.toBeInTheDocument();
  });
});

describe("LiveSessionsPanel — save (PATCH edit path + error fallbacks)", () => {
  it("saves an edited session via PATCH /api/sessions/[id]", async () => {
    apiClientMock.mockResolvedValueOnce([UPCOMING]); // initial load
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Future workshop");

    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Session title"), {
      target: { value: "Updated title" },
    });

    apiClientMock.mockResolvedValueOnce(undefined); // PATCH response
    apiClientMock.mockResolvedValueOnce([UPCOMING]); // reload after save
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(apiClientMock).toHaveBeenCalledWith(
        "/api/sessions/up1",
        "PATCH",
        expect.objectContaining({ title: "Updated title" }),
      );
    });
  });

  it("cancels an in-progress edit and resets the form", async () => {
    apiClientMock.mockResolvedValueOnce([UPCOMING]);
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Future workshop");
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("Session title")).toHaveValue("Future workshop");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByLabelText("Session title")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Schedule session" })).toBeInTheDocument();
  });

  it("shows the raw server error message for a non-future-date failure", async () => {
    apiClientMock.mockResolvedValueOnce([]); // initial load
    apiClientMock.mockRejectedValueOnce(new Error("Some other server error"));
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("No sessions scheduled.");

    fireEvent.change(screen.getByLabelText("Session title"), { target: { value: "X" } });
    fireEvent.change(screen.getByLabelText("Join link (https)"), {
      target: { value: "https://meet.example/x" },
    });
    fireEvent.change(screen.getByLabelText("Starts at"), {
      target: { value: "2026-08-01T10:00" },
    });
    const scheduleBtn = screen.getByRole("button", { name: "Schedule session" });
    await waitFor(() => expect(scheduleBtn).toBeEnabled());
    await user.click(scheduleBtn);

    expect(await screen.findByText("Some other server error")).toBeInTheDocument();
  });

  it("shows translated lockedError banner (not raw English message) on PATCH 403 FEATURE_LOCKED", async () => {
    apiClientMock.mockResolvedValueOnce([UPCOMING]); // initial load
    apiClientMock.mockRejectedValueOnce(
      Object.assign(new Error("This feature requires a higher plan"), { code: "FEATURE_LOCKED" }),
    );
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Future workshop");

    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByText(
        "The course owner's plan no longer includes live sessions. You can still delete sessions.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("This feature requires a higher plan")).not.toBeInTheDocument();
  });

  it("falls back to the generic request-failed message when the thrown error has no message", async () => {
    apiClientMock.mockResolvedValueOnce([]); // initial load
    apiClientMock.mockRejectedValueOnce(new Error(""));
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("No sessions scheduled.");

    fireEvent.change(screen.getByLabelText("Session title"), { target: { value: "X" } });
    fireEvent.change(screen.getByLabelText("Join link (https)"), {
      target: { value: "https://meet.example/x" },
    });
    fireEvent.change(screen.getByLabelText("Starts at"), {
      target: { value: "2026-08-01T10:00" },
    });
    const scheduleBtn = screen.getByRole("button", { name: "Schedule session" });
    await waitFor(() => expect(scheduleBtn).toBeEnabled());
    await user.click(scheduleBtn);

    expect(await screen.findByText("Request failed.")).toBeInTheDocument();
  });

  it("falls back to a 60-minute duration when the duration field is cleared", async () => {
    apiClientMock.mockResolvedValueOnce([]); // initial load
    apiClientMock.mockResolvedValueOnce({}); // POST response
    apiClientMock.mockResolvedValueOnce([]); // reload
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("No sessions scheduled.");

    fireEvent.change(screen.getByLabelText("Session title"), { target: { value: "X" } });
    fireEvent.change(screen.getByLabelText("Join link (https)"), {
      target: { value: "https://meet.example/x" },
    });
    fireEvent.change(screen.getByLabelText("Starts at"), {
      target: { value: "2026-08-01T10:00" },
    });
    fireEvent.change(screen.getByLabelText("Duration (minutes)"), { target: { value: "" } });

    const scheduleBtn = screen.getByRole("button", { name: "Schedule session" });
    await waitFor(() => expect(scheduleBtn).toBeEnabled());
    await user.click(scheduleBtn);

    await waitFor(() => {
      expect(apiClientMock).toHaveBeenCalledWith(
        "/api/courses/c1/sessions",
        "POST",
        expect.objectContaining({ durationMinutes: 60 }),
      );
    });
  });

  it("includes a trimmed note in the request body when one is entered", async () => {
    apiClientMock.mockResolvedValueOnce([]); // initial load
    apiClientMock.mockResolvedValueOnce({}); // POST response
    apiClientMock.mockResolvedValueOnce([]); // reload
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("No sessions scheduled.");

    fireEvent.change(screen.getByLabelText("Session title"), { target: { value: "X" } });
    fireEvent.change(screen.getByLabelText("Join link (https)"), {
      target: { value: "https://meet.example/x" },
    });
    fireEvent.change(screen.getByLabelText("Starts at"), {
      target: { value: "2026-08-01T10:00" },
    });
    fireEvent.change(screen.getByLabelText("Note (optional)"), {
      target: { value: "  Bring a laptop  " },
    });

    const scheduleBtn = screen.getByRole("button", { name: "Schedule session" });
    await waitFor(() => expect(scheduleBtn).toBeEnabled());
    await user.click(scheduleBtn);

    await waitFor(() => {
      expect(apiClientMock).toHaveBeenCalledWith(
        "/api/courses/c1/sessions",
        "POST",
        expect.objectContaining({ note: "Bring a laptop" }),
      );
    });
  });
});

describe("LiveSessionsPanel — edit fields default to empty when null, delete failure", () => {
  it("populates url/note as empty strings when editing a session that has neither", async () => {
    apiClientMock.mockResolvedValueOnce([PAST]); // PAST has url:null, note:null
    const user = userEvent.setup();
    renderPanel({ isTeacher: true });
    await screen.findByText("Past workshop");
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("Join link (https)")).toHaveValue("");
    expect(screen.getByLabelText("Note (optional)")).toHaveValue("");
  });

  it("shows a request-failed toast when deleting a session fails", async () => {
    const session = {
      id: "s1",
      title: "Kickoff call",
      url: "https://zoom.us/j/1",
      note: null,
      startsAt: new Date(Date.now() + 3600_000).toISOString(),
      durationMinutes: 60,
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    apiClientMock.mockResolvedValueOnce([session]); // initial load
    apiClientMock.mockRejectedValueOnce(new Error("boom")); // DELETE fails
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Kickoff call");
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const confirmBtn = await screen.findByRole("button", { name: "Delete" });
    await user.click(confirmBtn);

    expect(await screen.findByText("Request failed.")).toBeInTheDocument();
  });
});
