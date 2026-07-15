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

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(listResponse([], 0)));
  mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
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
