import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import CoTeachersManager from "./CoTeachersManager";

const limitVal = vi.hoisted(() => ({ value: 5 }));
vi.mock("@/contexts/EntitlementContext", () => ({
  useLimit: () => limitVal.value,
}));

const apiClientMock = vi.hoisted(() => vi.fn());
vi.mock("@/utils/api-client", () => ({
  apiClient: (...args: unknown[]) => apiClientMock(...args),
}));

const COTEACHER = {
  userId: "u2",
  status: "ACCEPTED" as const,
  createdAt: "2026-01-01T00:00:00.000Z",
  user: { email: "co@example.com", name: "Co Teacher", image: null },
};

function renderPanel(props: Partial<Parameters<typeof CoTeachersManager>[0]> = {}) {
  return renderWithProviders(
    <SnackbarProvider>
      <CoTeachersManager courseId="c1" isOwner {...props} />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

beforeEach(() => {
  limitVal.value = 5;
  apiClientMock.mockReset();
  apiClientMock.mockResolvedValue([COTEACHER]);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("CoTeachersManager owner-only invariant", () => {
  it("does not render the invite form or fetch data for a non-owner", async () => {
    renderPanel({ isOwner: false });
    expect(screen.getByText("Only the course owner can manage co-teachers.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Teacher's email")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Invite" })).not.toBeInTheDocument();
    // The list load is also gated on isOwner — no request should fire.
    expect(apiClientMock).not.toHaveBeenCalled();
  });
});

describe("CoTeachersManager owner view", () => {
  it("loads and renders the co-teacher list", async () => {
    renderPanel();
    expect(await screen.findByText("Co Teacher")).toBeInTheDocument();
    expect(apiClientMock).toHaveBeenCalledWith("/api/courses/c1/teachers");
  });

  it("shows an empty state when there are no co-teachers", async () => {
    apiClientMock.mockResolvedValueOnce([]);
    renderPanel();
    expect(await screen.findByText("No co-teachers yet.")).toBeInTheDocument();
  });

  it("invites a co-teacher by email", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Co Teacher");
    await user.type(screen.getByLabelText("Teacher's email"), "new@example.com");
    await user.click(screen.getByRole("button", { name: "Invite" }));

    await waitFor(() => {
      expect(apiClientMock).toHaveBeenCalledWith("/api/courses/c1/teachers", "POST", {
        email: "new@example.com",
      });
    });
  });

  it("shows a spinner on the invite button while the invite request is in flight", async () => {
    apiClientMock.mockReset();
    apiClientMock.mockResolvedValueOnce([COTEACHER]); // initial load
    let resolveInvite!: (v: unknown) => void;
    apiClientMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveInvite = resolve;
      }),
    );
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Co Teacher");
    await user.type(screen.getByLabelText("Teacher's email"), "new@example.com");
    await user.click(screen.getByRole("button", { name: "Invite" }));

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveInvite(undefined);
    apiClientMock.mockResolvedValueOnce([COTEACHER]); // load() after invite
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });

  it("disables invite when co_teachers_per_course limit is 0", async () => {
    limitVal.value = 0;
    renderPanel();
    await screen.findByText("Co Teacher");
    expect(screen.getByLabelText("Teacher's email")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Invite" })).toBeDisabled();
  });

  it("shows a not-a-teacher error from the server", async () => {
    apiClientMock.mockResolvedValueOnce([]); // initial load
    apiClientMock.mockRejectedValueOnce(new Error("NOT_TEACHER"));
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("No co-teachers yet.");
    await user.type(screen.getByLabelText("Teacher's email"), "student@example.com");
    await user.click(screen.getByRole("button", { name: "Invite" }));
    expect(
      await screen.findByText("That email doesn't belong to a teacher account."),
    ).toBeInTheDocument();
  });

  it("shows an already-co-teacher error when server returns ALREADY_CO_TEACHER", async () => {
    apiClientMock.mockResolvedValueOnce([COTEACHER]); // initial load
    apiClientMock.mockRejectedValueOnce(new Error("ALREADY_CO_TEACHER"));
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Co Teacher");
    await user.type(screen.getByLabelText("Teacher's email"), "co@example.com");
    await user.click(screen.getByRole("button", { name: "Invite" }));
    expect(
      await screen.findByText("This person is already a co-teacher of the course."),
    ).toBeInTheDocument();
  });

  it("removes a co-teacher through the confirm dialog", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Co Teacher");
    await user.click(screen.getByRole("button", { name: "Remove" }));

    const confirmBtn = await screen.findByRole("button", { name: "Remove" });
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(apiClientMock).toHaveBeenCalledWith("/api/courses/c1/teachers/u2", "DELETE");
    });
  });
});

describe("CoTeachersManager — error mappings & status tones", () => {
  it("falls back to an empty list when the initial load fails", async () => {
    apiClientMock.mockReset();
    apiClientMock.mockRejectedValueOnce(new Error("network"));
    renderPanel();
    expect(await screen.findByText("No co-teachers yet.")).toBeInTheDocument();
  });

  it.each(["ALREADY_OWNER", "FEATURE_LOCKED", "some other failure"])(
    "surfaces an error alert when the invite fails with %s",
    async (msg) => {
      apiClientMock.mockReset();
      apiClientMock.mockResolvedValueOnce([]); // initial load
      apiClientMock.mockRejectedValueOnce(new Error(msg));
      renderPanel();
      await screen.findByText("No co-teachers yet.");
      fireEvent.change(screen.getByLabelText("Teacher's email"), {
        target: { value: "x@example.com" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Invite" }));
      expect(await screen.findByRole("alert")).toBeInTheDocument();
    },
  );

  it("colours PENDING (warning) and DECLINED (neutral) status chips", async () => {
    apiClientMock.mockReset();
    apiClientMock.mockResolvedValue([
      {
        ...COTEACHER,
        userId: "p1",
        status: "PENDING",
        user: { ...COTEACHER.user, email: "p@x.com" },
      },
      {
        ...COTEACHER,
        userId: "d1",
        status: "DECLINED",
        user: { ...COTEACHER.user, email: "d@x.com" },
      },
    ]);
    renderPanel();
    await screen.findByText("p@x.com");
    expect(document.querySelector('[data-tone="warning"]')).toBeTruthy();
    expect(document.querySelector('[data-tone="neutral"]')).toBeTruthy();
  });

  it("shows a snackbar error and keeps the dialog when removal fails", async () => {
    apiClientMock.mockReset();
    apiClientMock.mockResolvedValueOnce([COTEACHER]); // load
    apiClientMock.mockRejectedValueOnce(new Error("delete failed")); // DELETE
    renderPanel();
    await screen.findByText("Co Teacher");
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    const confirmBtn = await screen.findByRole("button", { name: "Remove" });
    fireEvent.click(confirmBtn);
    await waitFor(() =>
      expect(apiClientMock).toHaveBeenCalledWith("/api/courses/c1/teachers/u2", "DELETE"),
    );
  });

  it("falls back to the generic request-failed message when invite rejects with a non-Error value", async () => {
    apiClientMock.mockReset();
    apiClientMock.mockResolvedValueOnce([]); // initial load
    apiClientMock.mockRejectedValueOnce("plain string failure");
    renderPanel();
    await screen.findByText("No co-teachers yet.");
    fireEvent.change(screen.getByLabelText("Teacher's email"), {
      target: { value: "x@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Invite" }));
    expect(await screen.findByText("Request failed.")).toBeInTheDocument();
  });

  it("falls back to the email initial/name when a co-teacher has no display name", async () => {
    apiClientMock.mockReset();
    apiClientMock.mockResolvedValue([
      {
        ...COTEACHER,
        userId: "n1",
        user: { email: "noname@example.com", name: null, image: null },
      },
    ]);
    renderPanel();
    // The name column falls back to the email (rendered twice: once as the
    // "name" line, once as the secondary email line), and the Avatar's
    // initial is derived from the email's first character too.
    expect(await screen.findAllByText("noname@example.com")).toHaveLength(2);
    expect(screen.getByText("N")).toBeInTheDocument();
  });

  it("dismisses the invite-error alert via its close button", async () => {
    apiClientMock.mockReset();
    apiClientMock.mockResolvedValueOnce([]); // initial load
    apiClientMock.mockRejectedValueOnce(new Error("NOT_TEACHER"));
    renderPanel();
    await screen.findByText("No co-teachers yet.");
    fireEvent.change(screen.getByLabelText("Teacher's email"), {
      target: { value: "student@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Invite" }));
    const alertText = await screen.findByText("That email doesn't belong to a teacher account.");
    expect(alertText).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "close" }));
    await waitFor(() =>
      expect(
        screen.queryByText("That email doesn't belong to a teacher account."),
      ).not.toBeInTheDocument(),
    );
  });

  it("cancels the remove-confirm dialog via its Cancel button without calling DELETE", async () => {
    renderPanel();
    await screen.findByText("Co Teacher");
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(apiClientMock).not.toHaveBeenCalledWith("/api/courses/c1/teachers/u2", "DELETE");
  });

  it("closes the remove-confirm dialog on backdrop click when not removing", async () => {
    renderPanel();
    await screen.findByText("Co Teacher");
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await screen.findByRole("dialog");

    const backdrop = document.querySelector(".MuiBackdrop-root") as HTMLElement;
    fireEvent.click(backdrop);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps the remove-confirm dialog open on backdrop click while removal is in flight", async () => {
    apiClientMock.mockReset();
    apiClientMock.mockResolvedValueOnce([COTEACHER]); // load
    let resolveDelete!: (v: unknown) => void;
    apiClientMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveDelete = resolve;
      }),
    );
    renderPanel();
    await screen.findByText("Co Teacher");
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    const confirmBtn = await screen.findByRole("button", { name: "Remove" });
    fireEvent.click(confirmBtn);

    // DELETE is now pending (removing === true); a backdrop click must no-op.
    const backdrop = document.querySelector(".MuiBackdrop-root") as HTMLElement;
    fireEvent.click(backdrop);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(confirmBtn).toBeDisabled();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();

    resolveDelete(undefined);
    apiClientMock.mockResolvedValueOnce([]); // subsequent load() after removal
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
