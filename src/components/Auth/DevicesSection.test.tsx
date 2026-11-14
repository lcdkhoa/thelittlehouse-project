import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { renderWithProviders as renderBase } from "../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import DevicesSection from "./DevicesSection";

const useSession = vi.fn();
const listSessions = vi.fn();
const revokeSession = vi.fn();
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () => useSession(),
    listSessions: (...args: unknown[]) => listSessions(...args),
    revokeSession: (...args: unknown[]) => revokeSession(...args),
  },
}));

function renderWithProviders(ui: ReactElement) {
  return renderBase(<SnackbarProvider>{ui}</SnackbarProvider>);
}

function session(
  overrides: Partial<{
    id: string;
    token: string;
    userAgent: string | null;
    ipAddress: string | null;
    updatedAt: string;
  }> = {},
) {
  return {
    id: "s1",
    token: "tok-1",
    userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/120",
    ipAddress: "1.2.3.4",
    updatedAt: "2026-01-01T10:00:00.000Z",
    ...overrides,
  };
}

beforeEach(() => {
  useSession.mockReturnValue({ data: { session: { token: "tok-1" } } });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("DevicesSection — loading + errors", () => {
  it("shows a spinner while loading", () => {
    listSessions.mockReturnValue(new Promise(() => {}));
    renderWithProviders(<DevicesSection />);
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("shows a load error message from the server", async () => {
    listSessions.mockResolvedValue({ data: null, error: { message: "Custom load error" } });
    renderWithProviders(<DevicesSection />);
    expect(await screen.findByText("Custom load error")).toBeInTheDocument();
  });

  it("falls back to a generic error message when the thrown error carries none", async () => {
    listSessions.mockRejectedValue("not an Error instance");
    renderWithProviders(<DevicesSection />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("shows the empty state when there are no sessions", async () => {
    listSessions.mockResolvedValue({ data: [], error: null });
    renderWithProviders(<DevicesSection />);
    expect(await screen.findByText(/no active sessions/i)).toBeInTheDocument();
  });

  it("treats a null data payload (no error) as an empty session list", async () => {
    listSessions.mockResolvedValue({ data: null, error: null });
    renderWithProviders(<DevicesSection />);
    expect(await screen.findByText(/no active sessions/i)).toBeInTheDocument();
  });
});

describe("DevicesSection — session list", () => {
  it("marks the current session with a 'This device' chip and no sign-out button", async () => {
    listSessions.mockResolvedValue({ data: [session()], error: null });
    renderWithProviders(<DevicesSection />);
    expect(await screen.findByText("This device")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /sign out/i })).not.toBeInTheDocument();
  });

  it("shows a sign-out button for a non-current session", async () => {
    useSession.mockReturnValue({ data: { session: { token: "tok-current" } } });
    listSessions.mockResolvedValue({ data: [session({ token: "tok-other" })], error: null });
    renderWithProviders(<DevicesSection />);
    expect(await screen.findByRole("button", { name: /sign out/i })).toBeInTheDocument();
    expect(screen.queryByText("This device")).not.toBeInTheDocument();
  });

  it("detects browser/OS from the user agent string", async () => {
    listSessions.mockResolvedValue({
      data: [session({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS) Safari/604" })],
      error: null,
    });
    renderWithProviders(<DevicesSection />);
    expect(await screen.findByText("Safari · iOS")).toBeInTheDocument();
  });

  it("shows 'Unknown device' when userAgent is missing", async () => {
    listSessions.mockResolvedValue({ data: [session({ userAgent: null })], error: null });
    renderWithProviders(<DevicesSection />);
    expect(await screen.findByText("Unknown device")).toBeInTheDocument();
  });

  it("falls back to a bare browser name when the OS can't be detected", async () => {
    listSessions.mockResolvedValue({
      data: [session({ userAgent: "SomeBot/1.0 Chrome/1.0" })],
      error: null,
    });
    renderWithProviders(<DevicesSection />);
    expect(await screen.findByText("Chrome")).toBeInTheDocument();
  });

  it("shows the masked IP address and last-active time when present", async () => {
    listSessions.mockResolvedValue({ data: [session()], error: null });
    renderWithProviders(<DevicesSection />);
    // The full address never reaches the DOM — only the masked network does.
    expect(await screen.findByText("1.2.x.x")).toBeInTheDocument();
    expect(screen.queryByText(/1\.2\.3\.4/)).not.toBeInTheDocument();
    // "Today, HH:mm" / "MM/DD, HH:mm" depend on the runner's clock; the time
    // shape is stable, a hardcoded hour is not.
    expect(screen.getByText(/\d{2}:\d{2}$/)).toBeInTheDocument();
  });

  it("masks the ip", async () => {
    listSessions.mockResolvedValue({ data: [session({ ipAddress: "14.231.5.9" })], error: null });
    renderWithProviders(<DevicesSection />);
    expect(await screen.findByText("14.231.x.x")).toBeInTheDocument();
    expect(screen.queryByText(/14\.231\.5\.9/)).not.toBeInTheDocument();
  });

  it("current session has no sign-out button", async () => {
    listSessions.mockResolvedValue({ data: [session({ token: "tok-1" })], error: null });
    renderWithProviders(<DevicesSection />);
    await screen.findByText("This device");
    expect(screen.queryByRole("button", { name: /sign out/i })).not.toBeInTheDocument();
  });

  it("omits the IP/time line when ipAddress and updatedAt are both absent", async () => {
    listSessions.mockResolvedValue({
      data: [session({ ipAddress: null, updatedAt: undefined as unknown as string })],
      error: null,
    });
    renderWithProviders(<DevicesSection />);
    await screen.findByText("This device");
    expect(screen.queryByText(/1\.2\.3\.4/)).not.toBeInTheDocument();
    expect(screen.queryByText(/active/i)).not.toBeInTheDocument();
  });

  it("detects Edge from the user agent string", async () => {
    listSessions.mockResolvedValue({
      data: [session({ userAgent: "Mozilla/5.0 (Windows NT 10.0) Edg/120" })],
      error: null,
    });
    renderWithProviders(<DevicesSection />);
    expect(await screen.findByText("Edge · Windows")).toBeInTheDocument();
  });

  it("detects Firefox from the user agent string", async () => {
    listSessions.mockResolvedValue({
      data: [session({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) Firefox/120" })],
      error: null,
    });
    renderWithProviders(<DevicesSection />);
    expect(await screen.findByText("Firefox · Linux")).toBeInTheDocument();
  });

  it("detects Android from the user agent string", async () => {
    listSessions.mockResolvedValue({
      data: [session({ userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/120" })],
      error: null,
    });
    renderWithProviders(<DevicesSection />);
    expect(await screen.findByText("Chrome · Android")).toBeInTheDocument();
  });

  it("detects macOS from the user agent string", async () => {
    listSessions.mockResolvedValue({
      data: [session({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X) Chrome/120" })],
      error: null,
    });
    renderWithProviders(<DevicesSection />);
    expect(await screen.findByText("Chrome · macOS")).toBeInTheDocument();
  });

  it("falls back to a translated 'Browser' label when no known browser matches", async () => {
    listSessions.mockResolvedValue({
      data: [session({ userAgent: "SomeWeirdBot/1.0 (Windows NT 10.0)" })],
      error: null,
    });
    renderWithProviders(<DevicesSection />);
    expect(await screen.findByText("Browser · Windows")).toBeInTheDocument();
  });

  it("shows a generic load-failed message when the server error carries no message", async () => {
    listSessions.mockResolvedValue({ data: null, error: {} });
    renderWithProviders(<DevicesSection />);
    expect(await screen.findByText("Could not load the device list.")).toBeInTheDocument();
  });
});

describe("DevicesSection — revoke flow", () => {
  it("revokes a session, reloads the list, and shows a success toast", async () => {
    listSessions
      .mockResolvedValueOnce({
        data: [session({ token: "tok-other" }), session({ id: "s-current", token: "tok-1" })],
        error: null,
      })
      .mockResolvedValueOnce({ data: [session({ id: "s-current", token: "tok-1" })], error: null });
    revokeSession.mockResolvedValue({});
    const u = userEvent.setup();
    renderWithProviders(<DevicesSection />);
    await u.click(await screen.findByRole("button", { name: /sign out/i }));

    expect(revokeSession).toHaveBeenCalledWith({ token: "tok-other" });
    await waitFor(() => expect(screen.getByText(/device signed out/i)).toBeInTheDocument());
    expect(listSessions).toHaveBeenCalledTimes(2);
  });

  it("disables the clicked device's Sign out button and shows a spinner while revoking", async () => {
    listSessions.mockResolvedValue({
      data: [session({ token: "tok-other" }), session({ id: "s-other-2", token: "tok-other-2" })],
      error: null,
    });
    let resolveRevoke!: () => void;
    revokeSession.mockReturnValue(
      new Promise((resolve) => {
        resolveRevoke = () => resolve({});
      }),
    );
    const u = userEvent.setup();
    renderWithProviders(<DevicesSection />);
    const buttons = await screen.findAllByRole("button", { name: /sign out/i });
    await u.click(buttons[0]);

    expect(buttons[0]).toBeDisabled();
    expect(buttons[1]).not.toBeDisabled();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveRevoke();
    await waitFor(() => expect(buttons[0]).not.toBeDisabled());
  });

  it("shows an error and re-enables the button when revoke fails", async () => {
    listSessions.mockResolvedValue({ data: [session({ token: "tok-other" })], error: null });
    revokeSession.mockRejectedValue(new Error("Revoke boom"));
    const u = userEvent.setup();
    renderWithProviders(<DevicesSection />);
    const btn = await screen.findByRole("button", { name: /sign out/i });
    await u.click(btn);

    expect(await screen.findByText("Revoke boom")).toBeInTheDocument();
    expect(btn).not.toBeDisabled();
  });

  it("shows a generic revoke-failed message when the rejection carries no Error", async () => {
    listSessions.mockResolvedValue({ data: [session({ token: "tok-other" })], error: null });
    revokeSession.mockRejectedValue("not an Error instance");
    const u = userEvent.setup();
    renderWithProviders(<DevicesSection />);
    const btn = await screen.findByRole("button", { name: /sign out/i });
    await u.click(btn);

    expect(await screen.findByText("Could not revoke.")).toBeInTheDocument();
  });
});
