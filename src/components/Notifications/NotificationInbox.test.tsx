import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import NotificationInbox from "./NotificationInbox";
import type { NotificationItem } from "./NotificationListItem";

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push }) }));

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

function page(items: NotificationItem[], unreadCount: number, nextCursor: string | null = null) {
  return {
    ok: true,
    json: async () => ({ success: true, data: { items, unreadCount, nextCursor } }),
  };
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("NotificationInbox", () => {
  it("shows a loading spinner, then the fetched items", async () => {
    vi.mocked(fetch).mockResolvedValue(page([item()], 1) as Response);
    renderWithProviders(<NotificationInbox />);
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(await screen.findByText("Welcome")).toBeInTheDocument();
  });

  it("shows the empty state when there are no notifications", async () => {
    vi.mocked(fetch).mockResolvedValue(page([], 0) as Response);
    renderWithProviders(<NotificationInbox />);
    expect(await screen.findByText(/you're all caught up/i)).toBeInTheDocument();
  });

  it("swallows a fetch failure and settles into the empty state, not a stuck spinner", async () => {
    vi.mocked(fetch).mockRejectedValue(new Error("network down"));
    renderWithProviders(<NotificationInbox />);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
    expect(screen.getByText(/you're all caught up/i)).toBeInTheDocument();
  });

  it("shows Mark all as read only when there is an unread count", async () => {
    vi.mocked(fetch).mockResolvedValue(page([item()], 1) as Response);
    renderWithProviders(<NotificationInbox />);
    expect(await screen.findByRole("button", { name: /mark all as read/i })).toBeInTheDocument();
  });

  it("hides Mark all as read when nothing is unread", async () => {
    vi.mocked(fetch).mockResolvedValue(page([item({ read: true })], 0) as Response);
    renderWithProviders(<NotificationInbox />);
    await screen.findByText("Welcome");
    expect(screen.queryByRole("button", { name: /mark all as read/i })).not.toBeInTheDocument();
  });

  it("marks all read locally and fires the read-all request", async () => {
    vi.mocked(fetch).mockResolvedValue(
      page([item(), item({ id: "n2", title: "Second" })], 2) as Response,
    );
    const u = userEvent.setup();
    renderWithProviders(<NotificationInbox />);
    await screen.findByText("Welcome");
    await u.click(screen.getByRole("button", { name: /mark all as read/i }));

    expect(screen.queryByRole("button", { name: /mark all as read/i })).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/notifications/read-all", { method: "POST" });
  });

  it("marks an item read and navigates when it has a ctaUrl", async () => {
    vi.mocked(fetch).mockResolvedValue(page([item({ ctaUrl: "/courses/x" })], 1) as Response);
    const u = userEvent.setup();
    renderWithProviders(<NotificationInbox />);
    await u.click(await screen.findByText("Welcome"));

    expect(push).toHaveBeenCalledWith("/courses/x");
    expect(fetch).toHaveBeenCalledWith(
      "/api/notifications/n1",
      expect.objectContaining({ method: "PATCH" }),
    );
  });

  it("does not navigate when the clicked item has no ctaUrl", async () => {
    vi.mocked(fetch).mockResolvedValue(page([item({ ctaUrl: null })], 1) as Response);
    const u = userEvent.setup();
    renderWithProviders(<NotificationInbox />);
    await u.click(await screen.findByText("Welcome"));
    expect(push).not.toHaveBeenCalled();
  });

  it("dismisses an item, removing it from the list and firing the dismiss request", async () => {
    vi.mocked(fetch).mockResolvedValue(page([item()], 1) as Response);
    const u = userEvent.setup();
    renderWithProviders(<NotificationInbox />);
    await screen.findByText("Welcome");
    await u.click(screen.getByRole("button", { name: /dismiss/i }));

    expect(screen.queryByText("Welcome")).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      "/api/notifications/n1",
      expect.objectContaining({ body: JSON.stringify({ action: "dismiss" }) }),
    );
  });

  it("shows a Load more button only when a nextCursor is present, and appends the next page", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(page([item()], 1, "cursor-2") as Response)
      .mockResolvedValueOnce(
        page([item({ id: "n2", title: "Second page item" })], 1, null) as Response,
      );
    const u = userEvent.setup();
    renderWithProviders(<NotificationInbox />);
    const loadMore = await screen.findByRole("button", { name: /load more/i });

    await u.click(loadMore);
    expect(await screen.findByText("Second page item")).toBeInTheDocument();
    // No further cursor → the button disappears once the last page loads.
    expect(screen.queryByRole("button", { name: /load more/i })).not.toBeInTheDocument();
  });

  it("hides Load more entirely when the first page has no nextCursor", async () => {
    vi.mocked(fetch).mockResolvedValue(page([item()], 1, null) as Response);
    renderWithProviders(<NotificationInbox />);
    await screen.findByText("Welcome");
    expect(screen.queryByRole("button", { name: /load more/i })).not.toBeInTheDocument();
  });

  it("keeps the current list when loadMore's fetch fails, so the button stays retryable", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(page([item()], 1, "cursor-2") as Response)
      .mockRejectedValueOnce(new Error("network down"));
    const u = userEvent.setup();
    renderWithProviders(<NotificationInbox />);
    const loadMore = await screen.findByRole("button", { name: /load more/i });
    await u.click(loadMore);

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Welcome")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /load more/i })).toBeInTheDocument();
  });
});
