import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import HeaderNotificationBell from "./HeaderNotificationBell";
import type { NotificationItem } from "@/components/Notifications/NotificationListItem";

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push }) }));

const mockUseAuth = vi.fn();
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => mockUseAuth() }));

const mockGetSupabaseBrowser = vi.fn();
vi.mock("@/lib/supabase-browser", () => ({ getSupabaseBrowser: () => mockGetSupabaseBrowser() }));

function item(overrides: Partial<NotificationItem> = {}): NotificationItem {
  return {
    id: "n1",
    type: "SYSTEM",
    title: "Welcome",
    body: "Thanks for joining",
    ctaUrl: null,
    publishAt: "2026-01-01T00:00:00.000Z",
    read: false,
    ...overrides,
  };
}

function listResponse(items: NotificationItem[], unreadCount: number) {
  return { ok: true, json: async () => ({ success: true, data: { items, unreadCount } }) };
}

/** Drive the Page Visibility API the way a browser would. */
function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}

function tokenResponse(ok: boolean, success = true) {
  return { ok, json: async () => ({ success }) };
}

/** A fake Supabase Realtime client good enough to drive the subscription effect. */
function fakeSupabase() {
  const channel = {
    on: vi.fn().mockReturnThis(),
    subscribe: vi.fn().mockReturnThis(),
  };
  return {
    realtime: { setAuth: vi.fn().mockResolvedValue(undefined) },
    channel: vi.fn().mockReturnValue(channel),
    removeChannel: vi.fn(),
    _channel: channel,
  };
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(listResponse([], 0)));
  mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
  mockGetSupabaseBrowser.mockReturnValue(null);
  setVisibility("visible");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("HeaderNotificationBell — visibility gating", () => {
  it("renders nothing while the session is loading", () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false, isLoading: true });
    const { container } = renderWithProviders(<HeaderNotificationBell />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing for an anonymous (signed-out) visitor", () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false, isLoading: false });
    const { container } = renderWithProviders(<HeaderNotificationBell />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the bell for a signed-in user", async () => {
    renderWithProviders(<HeaderNotificationBell />);
    expect(await screen.findByRole("button")).toBeInTheDocument();
  });
});

describe("HeaderNotificationBell — badge + dropdown", () => {
  it("shows no numeric badge when there are zero unread notifications", async () => {
    renderWithProviders(<HeaderNotificationBell />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByText(/^[1-9]/)).not.toBeInTheDocument();
  });

  it("shows the unread count badge once polling loads notifications", async () => {
    vi.mocked(fetch).mockResolvedValue(listResponse([item()], 3));
    renderWithProviders(<HeaderNotificationBell />);
    expect(await screen.findByText("3")).toBeInTheDocument();
  });

  it("opens the dropdown and loads items on click", async () => {
    vi.mocked(fetch).mockResolvedValue(listResponse([item()], 1));
    const u = userEvent.setup();
    renderWithProviders(<HeaderNotificationBell />);
    await u.click(await screen.findByRole("button"));
    expect(await screen.findByText("Welcome")).toBeInTheDocument();
  });

  it("shows the empty state in the dropdown when there are no items", async () => {
    const u = userEvent.setup();
    renderWithProviders(<HeaderNotificationBell />);
    await u.click(await screen.findByRole("button"));
    expect(await screen.findByText(/you're all caught up/i)).toBeInTheDocument();
  });

  it("marks an item read and navigates on click when it carries a ctaUrl", async () => {
    vi.mocked(fetch).mockResolvedValue(listResponse([item({ ctaUrl: "/courses/x" })], 1));
    const u = userEvent.setup();
    renderWithProviders(<HeaderNotificationBell />);
    await u.click(await screen.findByRole("button"));
    await u.click(await screen.findByText("Welcome"));

    expect(push).toHaveBeenCalledWith("/courses/x");
    // Clicking an item also closes the dropdown menu.
    await waitFor(() => expect(screen.queryByText("Welcome")).not.toBeInTheDocument());
  });

  it("does not navigate when the clicked item's ctaUrl is protocol-relative", async () => {
    vi.mocked(fetch).mockResolvedValue(listResponse([item({ ctaUrl: "//evil.example" })], 1));
    const u = userEvent.setup();
    renderWithProviders(<HeaderNotificationBell />);
    await u.click(await screen.findByRole("button"));
    await u.click(await screen.findByText("Welcome"));

    expect(push).not.toHaveBeenCalled();
  });

  it("does not navigate when the clicked item's ctaUrl is a backslash escape", async () => {
    vi.mocked(fetch).mockResolvedValue(listResponse([item({ ctaUrl: "/\\evil" })], 1));
    const u = userEvent.setup();
    renderWithProviders(<HeaderNotificationBell />);
    await u.click(await screen.findByRole("button"));
    await u.click(await screen.findByText("Welcome"));

    expect(push).not.toHaveBeenCalled();
  });

  it("marks all read and hides the mark-all-read button", async () => {
    vi.mocked(fetch).mockResolvedValue(listResponse([item()], 1));
    const u = userEvent.setup();
    renderWithProviders(<HeaderNotificationBell />);
    await u.click(await screen.findByRole("button"));
    await u.click(await screen.findByRole("button", { name: /mark all as read/i }));

    expect(fetch).toHaveBeenCalledWith("/api/notifications/read-all", { method: "POST" });
    expect(screen.queryByRole("button", { name: /mark all as read/i })).not.toBeInTheDocument();
  });

  it("shows the View all link only once there are items", async () => {
    const u = userEvent.setup();
    renderWithProviders(<HeaderNotificationBell />);
    await u.click(await screen.findByRole("button"));
    await screen.findByText(/you're all caught up/i);
    expect(screen.queryByRole("link", { name: /view all/i })).not.toBeInTheDocument();
  });

  it("links View all to /notification when there are items", async () => {
    vi.mocked(fetch).mockResolvedValue(listResponse([item()], 1));
    const u = userEvent.setup();
    renderWithProviders(<HeaderNotificationBell />);
    await u.click(await screen.findByRole("button"));
    const viewAll = await screen.findByRole("link", { name: /view all/i });
    expect(viewAll).toHaveAttribute("href", "/notification");
  });
});

describe("HeaderNotificationBell — visibility-driven poll safety net", () => {
  it("does not reload while the tab is hidden", async () => {
    renderWithProviders(<HeaderNotificationBell />);
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));

    setVisibility("hidden");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("reloads once the tab becomes visible again", async () => {
    renderWithProviders(<HeaderNotificationBell />);
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));

    setVisibility("hidden");
    setVisibility("visible");
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });
});

describe("HeaderNotificationBell — Supabase Realtime subscription", () => {
  it("degrades silently to polling when Realtime isn't configured", async () => {
    mockGetSupabaseBrowser.mockReturnValue(null);
    renderWithProviders(<HeaderNotificationBell />);
    expect(await screen.findByRole("button")).toBeInTheDocument();
    // No crash, no attempt to reach the realtime-token endpoint.
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith("/api/notifications?limit=20", expect.anything()),
    );
    expect(
      vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes("realtime-token")),
    ).toBe(false);
  });

  it("authenticates then subscribes, and a postgres_changes event triggers a reload", async () => {
    const supabase = fakeSupabase();
    mockGetSupabaseBrowser.mockReturnValue(supabase);
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).includes("realtime-token")) {
        return {
          ok: true,
          json: async () => ({ success: true, data: { token: "tok" } }),
        } as Response;
      }
      return listResponse([], 0) as unknown as Response;
    });

    renderWithProviders(<HeaderNotificationBell />);
    await waitFor(() => expect(supabase._channel.subscribe).toHaveBeenCalled());
    expect(supabase.realtime.setAuth).toHaveBeenCalledWith("tok");

    const fetchCallsBefore = vi.mocked(fetch).mock.calls.length;
    // Simulate the server pushing a postgres_changes event for the notifications table.
    const notificationsHandler = supabase._channel.on.mock.calls.find(
      (c: unknown[]) => (c[1] as { table: string }).table === "notifications",
    )?.[2];
    await notificationsHandler?.();
    expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(fetchCallsBefore);
  });

  it("does not subscribe when the realtime-token endpoint responds not-ok", async () => {
    const supabase = fakeSupabase();
    mockGetSupabaseBrowser.mockReturnValue(supabase);
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).includes("realtime-token"))
        return tokenResponse(false) as unknown as Response;
      return listResponse([], 0) as unknown as Response;
    });

    renderWithProviders(<HeaderNotificationBell />);
    await screen.findByRole("button");
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(supabase._channel.subscribe).not.toHaveBeenCalled();
  });

  it("does not subscribe when the realtime-token payload reports failure", async () => {
    const supabase = fakeSupabase();
    mockGetSupabaseBrowser.mockReturnValue(supabase);
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).includes("realtime-token"))
        return tokenResponse(true, false) as unknown as Response;
      return listResponse([], 0) as unknown as Response;
    });

    renderWithProviders(<HeaderNotificationBell />);
    await screen.findByRole("button");
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(supabase._channel.subscribe).not.toHaveBeenCalled();
  });

  it("does not subscribe when fetching the realtime token throws", async () => {
    const supabase = fakeSupabase();
    mockGetSupabaseBrowser.mockReturnValue(supabase);
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).includes("realtime-token")) throw new Error("network down");
      return listResponse([], 0) as unknown as Response;
    });

    renderWithProviders(<HeaderNotificationBell />);
    await screen.findByRole("button");
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(supabase._channel.subscribe).not.toHaveBeenCalled();
  });

  it("tears down the channel subscription and refresh timer on unmount", async () => {
    const supabase = fakeSupabase();
    mockGetSupabaseBrowser.mockReturnValue(supabase);
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).includes("realtime-token")) {
        return {
          ok: true,
          json: async () => ({ success: true, data: { token: "tok" } }),
        } as Response;
      }
      return listResponse([], 0) as unknown as Response;
    });

    const { unmount } = renderWithProviders(<HeaderNotificationBell />);
    await waitFor(() => expect(supabase._channel.subscribe).toHaveBeenCalled());
    unmount();
    expect(supabase.removeChannel).toHaveBeenCalledWith(supabase._channel);
  });

  it("tears down cleanly on unmount even when authentication never subscribed", async () => {
    const supabase = fakeSupabase();
    mockGetSupabaseBrowser.mockReturnValue(supabase);
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).includes("realtime-token"))
        return tokenResponse(false) as unknown as Response;
      return listResponse([], 0) as unknown as Response;
    });

    const { unmount } = renderWithProviders(<HeaderNotificationBell />);
    await screen.findByRole("button");
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(() => unmount()).not.toThrow();
    expect(supabase.removeChannel).toHaveBeenCalledWith(supabase._channel);
  });

  it("skips the subscribe when the component unmounts before authentication resolves", async () => {
    const supabase = fakeSupabase();
    mockGetSupabaseBrowser.mockReturnValue(supabase);
    let resolveToken!: (v: Response) => void;
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).includes("realtime-token")) {
        return new Promise<Response>((resolve) => {
          resolveToken = resolve;
        });
      }
      return listResponse([], 0) as unknown as Response;
    });

    const { unmount } = renderWithProviders(<HeaderNotificationBell />);
    await screen.findByRole("button");
    unmount();
    resolveToken({
      ok: true,
      json: async () => ({ success: true, data: { token: "tok" } }),
    } as Response);
    await new Promise((r) => setTimeout(r, 0));

    expect(supabase._channel.subscribe).not.toHaveBeenCalled();
  });
});
