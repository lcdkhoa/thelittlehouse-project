import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import LiveSessionsPanel from "./LiveSessionsPanel";

// actorLive = the signed-in user's own plan; ownerLive = the course owner's plan.
// The server gates live_sessions on the OWNER's tier and skips the gate for admin.
const flags = vi.hoisted(() => ({
  actorLive: true,
  ownerLive: true,
  role: "teacher" as string,
}));
vi.mock("@/contexts/EntitlementContext", () => ({
  useFeature: (key: string) => ({
    allowed: key === "live_sessions" ? flags.actorLive : true,
    requiredPlan: null,
  }),
}));
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: (key: string) => (key === "live_sessions" ? flags.ownerLive : false),
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1", role: flags.role } }),
}));

const apiClientMock = vi.hoisted(() => vi.fn());
vi.mock("@/utils/api-client", () => ({
  apiClient: (...args: unknown[]) => apiClientMock(...args),
}));

// Stub the date/time picker with a minimal input so tests can drive `startsAt`
// without simulating the wheel-based popover UI.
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

const SESSION = {
  id: "s1",
  title: "Kickoff call",
  url: "https://zoom.us/j/1",
  note: "Bring questions",
  startsAt: new Date(Date.now() + 3600_000).toISOString(),
  durationMinutes: 60,
  createdAt: "2026-01-01T00:00:00.000Z",
};

function renderPanel(props: Partial<Parameters<typeof LiveSessionsPanel>[0]> = {}) {
  return renderWithProviders(
    <SnackbarProvider>
      <LiveSessionsPanel courseId="c1" isTeacher {...props} />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

beforeEach(() => {
  flags.actorLive = true;
  flags.ownerLive = true;
  flags.role = "teacher";
  apiClientMock.mockReset();
  apiClientMock.mockResolvedValue([SESSION]);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("LiveSessionsPanel", () => {
  it("loads and renders the session list", async () => {
    renderPanel();
    expect(await screen.findByText("Kickoff call")).toBeInTheDocument();
    expect(apiClientMock).toHaveBeenCalledWith("/api/courses/c1/sessions");
  });

  it("shows an empty state when there are no sessions", async () => {
    apiClientMock.mockResolvedValueOnce([]);
    renderPanel();
    expect(await screen.findByText("No sessions scheduled.")).toBeInTheDocument();
  });

  it("hides the create form for non-teachers", async () => {
    renderPanel({ isTeacher: false });
    await screen.findByText("Kickoff call");
    expect(screen.queryByLabelText("Session title")).not.toBeInTheDocument();
  });

  it("disables the form fields when live_sessions is not entitled", async () => {
    flags.actorLive = false;
    flags.ownerLive = false;
    renderPanel();
    await screen.findByText("Kickoff call");
    expect(screen.getByLabelText("Session title")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Schedule session" })).toBeDisabled();
  });

  describe("gate on the course OWNER's tier (D-219)", () => {
    it("CO-TEACHER on a free plan, owner entitled ⇒ form enabled (server accepts)", async () => {
      flags.actorLive = false;
      flags.ownerLive = true;
      renderPanel();
      await screen.findByText("Kickoff call");
      expect(screen.getByLabelText("Session title")).toBeEnabled();
    });

    it("CO-TEACHER on a paid plan, owner not entitled ⇒ form locked (server would 403)", async () => {
      flags.actorLive = true;
      flags.ownerLive = false;
      renderPanel();
      await screen.findByText("Kickoff call");
      expect(screen.getByLabelText("Session title")).toBeDisabled();
      expect(screen.getByRole("button", { name: "Schedule session" })).toBeDisabled();
    });

    it("ADMIN ⇒ form enabled even when the owner is not entitled (route skips the gate)", async () => {
      flags.role = "admin";
      flags.actorLive = false;
      flags.ownerLive = false;
      renderPanel();
      await screen.findByText("Kickoff call");
      expect(screen.getByLabelText("Session title")).toBeEnabled();
    });
  });

  it("creates a session via POST /api/courses/[id]/sessions", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Kickoff call");

    fireEvent.change(screen.getByLabelText("Session title"), { target: { value: "New session" } });
    fireEvent.change(screen.getByLabelText("Join link (https)"), {
      target: { value: "https://meet.example/x" },
    });
    fireEvent.change(screen.getByLabelText("Starts at"), {
      target: { value: "2026-08-01T10:00" },
    });

    const scheduleBtn = screen.getByRole("button", { name: "Schedule session" });
    await waitFor(() => expect(scheduleBtn).toBeEnabled());
    await user.click(scheduleBtn);

    await waitFor(() => {
      expect(apiClientMock).toHaveBeenCalledWith(
        "/api/courses/c1/sessions",
        "POST",
        expect.objectContaining({ title: "New session", url: "https://meet.example/x" }),
      );
    });
  });

  it("shows a future-date error when the server rejects a past start time", async () => {
    apiClientMock.mockResolvedValueOnce([]); // initial load
    apiClientMock.mockRejectedValueOnce(new Error("STARTS_AT_FUTURE"));
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("No sessions scheduled.");

    fireEvent.change(screen.getByLabelText("Session title"), { target: { value: "Past session" } });
    fireEvent.change(screen.getByLabelText("Join link (https)"), {
      target: { value: "https://meet.example/x" },
    });
    fireEvent.change(screen.getByLabelText("Starts at"), {
      target: { value: "2020-01-01T10:00" },
    });

    const scheduleBtn = screen.getByRole("button", { name: "Schedule session" });
    await waitFor(() => expect(scheduleBtn).toBeEnabled());
    await user.click(scheduleBtn);

    expect(await screen.findByText("Start time must be in the future.")).toBeInTheDocument();
  });

  it("populates the form when editing an existing session", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Kickoff call");
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("Session title")).toHaveValue("Kickoff call");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
  });

  it("deletes a session through the confirm dialog", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Kickoff call");
    await user.click(screen.getByRole("button", { name: "Delete" }));

    const dialog = await screen.findByRole("dialog");
    const confirmBtn = await screen.findByRole("button", { name: "Delete" });
    void dialog;
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(apiClientMock).toHaveBeenCalledWith("/api/sessions/s1", "DELETE");
    });
  });

  it("shows a spinner on the schedule button while the save request is in flight", async () => {
    apiClientMock.mockReset();
    apiClientMock.mockResolvedValueOnce([]); // initial load
    let resolveSave!: (v: unknown) => void;
    apiClientMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSave = resolve;
      }),
    );
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("No sessions scheduled.");

    fireEvent.change(screen.getByLabelText("Session title"), { target: { value: "New session" } });
    fireEvent.change(screen.getByLabelText("Join link (https)"), {
      target: { value: "https://meet.example/x" },
    });
    fireEvent.change(screen.getByLabelText("Starts at"), {
      target: { value: "2026-08-01T10:00" },
    });

    const scheduleBtn = screen.getByRole("button", { name: "Schedule session" });
    await waitFor(() => expect(scheduleBtn).toBeEnabled());
    await user.click(scheduleBtn);

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveSave(undefined);
    apiClientMock.mockResolvedValueOnce([]); // load() after save
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });

  it("shows a spinner on the delete-confirm button while the DELETE request is in flight", async () => {
    apiClientMock.mockReset();
    apiClientMock.mockResolvedValueOnce([SESSION]); // initial load
    let resolveDelete!: (v: unknown) => void;
    apiClientMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveDelete = resolve;
      }),
    );
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Kickoff call");
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const confirmBtn = await screen.findByRole("button", { name: "Delete" });
    await user.click(confirmBtn);

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveDelete(undefined);
    apiClientMock.mockResolvedValueOnce([]); // load() after remove
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });
});

describe("LiveSessionsPanel — class audience (P3-5)", () => {
  const classes = [
    { id: "clsA", title: "Morning", status: "ACTIVE" as const },
    { id: "clsOld", title: "Spring", status: "ENDED" as const },
  ];

  const fillForm = (title: string, link: string) => {
    fireEvent.change(screen.getByLabelText("Session title"), { target: { value: title } });
    fireEvent.change(screen.getByLabelText("Join link (https)"), { target: { value: link } });
    fireEvent.change(screen.getByLabelText("Starts at"), { target: { value: "2026-08-01T10:00" } });
  };

  it("hides the audience picker when the course has no MANAGED class", async () => {
    renderPanel();
    await screen.findByText("Kickoff call");
    expect(screen.queryByRole("combobox", { name: "For" })).not.toBeInTheDocument();
  });

  it("offers Whole course + ACTIVE classes only, and POSTs the picked classId", async () => {
    const user = userEvent.setup();
    renderPanel({ classes });
    await screen.findByText("Kickoff call");

    await user.click(screen.getByRole("combobox", { name: "For" }));
    expect(await screen.findByRole("option", { name: "Whole course" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Spring" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "Morning" }));

    fillForm("Class call", "https://meet.example/y");
    await user.click(screen.getByRole("button", { name: "Schedule session" }));

    await waitFor(() =>
      expect(apiClientMock).toHaveBeenCalledWith(
        "/api/courses/c1/sessions",
        "POST",
        expect.objectContaining({ classId: "clsA" }),
      ),
    );
  });

  it("labels a session that belongs to a class", async () => {
    apiClientMock.mockResolvedValue([{ ...SESSION, classId: "clsA" }]);
    renderPanel({ classes });
    expect(await screen.findByText("Morning")).toBeInTheDocument();
  });

  it("Whole course sends classId null", async () => {
    const user = userEvent.setup();
    renderPanel({ classes });
    await screen.findByText("Kickoff call");
    fillForm("All", "https://meet.example/z");
    await user.click(screen.getByRole("button", { name: "Schedule session" }));
    await waitFor(() =>
      expect(apiClientMock).toHaveBeenCalledWith(
        "/api/courses/c1/sessions",
        "POST",
        expect.objectContaining({ classId: null }),
      ),
    );
  });

  it("editing a session of an ENDED class keeps that class selectable", async () => {
    const user = userEvent.setup();
    apiClientMock.mockResolvedValue([{ ...SESSION, classId: "clsOld" }]);
    renderPanel({ classes });
    await screen.findByText("Kickoff call");
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("combobox", { name: "For" }));
    expect(await screen.findByRole("option", { name: "Spring" })).toBeInTheDocument();
  });
});

describe("LiveSessionsPanel — safe join URL (D-457 H1)", () => {
  it("url javascript: ⇒ nút Join là button disabled, không href/target", async () => {
    apiClientMock.mockResolvedValue([{ ...SESSION, url: "javascript:alert(1)" }]);
    renderPanel({ isTeacher: true });
    await screen.findByText("Kickoff call");
    const join = screen.getByRole("button", { name: "Join" });
    expect(join).toBeDisabled();
    expect(join).not.toHaveAttribute("href");
    expect(join).not.toHaveAttribute("target");
    expect(join).toHaveTextContent("Join");
  });

  it("student + buổi học đang mở + url javascript: ⇒ nút Join là button disabled", async () => {
    apiClientMock.mockResolvedValue([{ ...SESSION, url: "javascript:alert(1)" }]);
    renderPanel({ isTeacher: false });
    await screen.findByText("Kickoff call");
    const join = screen.getByRole("button", { name: "Join" });
    expect(join).toBeDisabled();
    expect(join).not.toHaveAttribute("href");
    expect(join).toHaveTextContent("Join");
  });

  it("url https ⇒ nút Join có href, target _blank, rel noopener và không disabled", async () => {
    apiClientMock.mockResolvedValue([{ ...SESSION, url: "https://meet.example/x" }]);
    renderPanel({ isTeacher: true });
    await screen.findByText("Kickoff call");
    const join = screen.getByRole("link", { name: "Join" });
    expect(join).toHaveAttribute("href", "https://meet.example/x");
    expect(join).toHaveAttribute("target", "_blank");
    expect(join.getAttribute("rel")).toContain("noopener");
    expect(join).not.toBeDisabled();
  });
});
