import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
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
  apiClientMock.mockResolvedValue([ANN]);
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
    apiClientMock.mockResolvedValueOnce([]);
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
    apiClientMock.mockResolvedValueOnce([]); // initial load
    apiClientMock.mockRejectedValueOnce(new Error(""));
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("No announcements yet.");
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "T" } });
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "B" } });
    await user.click(screen.getByRole("button", { name: "Post announcement" }));
    expect(await screen.findByText("Request failed.")).toBeInTheDocument();
  });
});
