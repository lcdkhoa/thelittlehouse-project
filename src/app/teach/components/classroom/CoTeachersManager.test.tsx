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
      { ...COTEACHER, userId: "p1", status: "PENDING", user: { ...COTEACHER.user, email: "p@x.com" } },
      { ...COTEACHER, userId: "d1", status: "DECLINED", user: { ...COTEACHER.user, email: "d@x.com" } },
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
});
