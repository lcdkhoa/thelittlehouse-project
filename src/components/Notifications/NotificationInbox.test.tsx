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

  it("settles into the empty state when the initial fetch resolves but the HTTP status is not ok", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, json: async () => ({}) } as Response);
    renderWithProviders(<NotificationInbox />);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
    expect(screen.getByText(/you're all caught up/i)).toBeInTheDocument();
  });

  it("settles into the empty state when the response body reports success: false", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ success: false }),
    } as Response);
    renderWithProviders(<NotificationInbox />);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
    expect(screen.getByText(/you're all caught up/i)).toBeInTheDocument();
  });

  it("ignores a stale initial-fetch response after the component unmounts", async () => {
    let resolveFetch: (v: Response) => void = () => {};
    vi.mocked(fetch).mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    const { unmount } = renderWithProviders(<NotificationInbox />);
    unmount();
    // Resolving after unmount must not attempt a state update on the unmounted
    // component (the `active` guard in both the .then and .finally handlers).
    resolveFetch(page([item()], 1) as Response);
    await new Promise((r) => setTimeout(r, 0));
  });

  it("does not re-mark or re-PATCH an already-read item, but still navigates via its ctaUrl", async () => {
    vi.mocked(fetch).mockResolvedValue(page([item({ read: true, ctaUrl: "/x" })], 0) as Response);
    const u = userEvent.setup();
    renderWithProviders(<NotificationInbox />);
    await u.click(await screen.findByText("Welcome"));

    expect(push).toHaveBeenCalledWith("/x");
    // Only the initial GET — no PATCH fired for an item that was already read.
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("marking one item read leaves a second, still-unread item eligible for its own read PATCH", async () => {
    vi.mocked(fetch).mockResolvedValue(
      page([item({ id: "n1", title: "First" }), item({ id: "n2", title: "Second" })], 2) as Response,
    );
    const u = userEvent.setup();
    renderWithProviders(<NotificationInbox />);
    await screen.findByText("First");

    await u.click(screen.getByText("First"));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/notifications/n1",
        expect.objectContaining({ body: JSON.stringify({ action: "read" }) }),
      ),
    );

    // n2 was untouched by n1's read-map, so clicking it still fires its own PATCH.
    await u.click(screen.getByText("Second"));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/notifications/n2",
        expect.objectContaining({ body: JSON.stringify({ action: "read" }) }),
      ),
    );
  });

  it("dismisses an already-read item without decrementing the unread count further", async () => {
    vi.mocked(fetch).mockResolvedValue(page([item({ read: true })], 0) as Response);
    const u = userEvent.setup();
    renderWithProviders(<NotificationInbox />);
    await screen.findByText("Welcome");
    await u.click(screen.getByRole("button", { name: /dismiss/i }));

    expect(screen.queryByText("Welcome")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /mark all as read/i })).not.toBeInTheDocument();
  });

  it("swallows a failed mark-as-read PATCH request without crashing", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(page([item()], 1) as Response)
      .mockRejectedValueOnce(new Error("patch failed"));
    const u = userEvent.setup();
    renderWithProviders(<NotificationInbox />);
    await u.click(await screen.findByText("Welcome"));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    // The item still shows as read locally despite the background PATCH failing.
    expect(screen.queryByRole("button", { name: /mark all as read/i })).not.toBeInTheDocument();
  });

  it("swallows a failed dismiss PATCH request without crashing", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(page([item()], 1) as Response)
      .mockRejectedValueOnce(new Error("patch failed"));
    const u = userEvent.setup();
    renderWithProviders(<NotificationInbox />);
    await screen.findByText("Welcome");
    await u.click(screen.getByRole("button", { name: /dismiss/i }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("Welcome")).not.toBeInTheDocument();
  });

  it("swallows a failed mark-all-read POST request without crashing", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(page([item()], 1) as Response)
      .mockRejectedValueOnce(new Error("post failed"));
    const u = userEvent.setup();
    renderWithProviders(<NotificationInbox />);
    await screen.findByText("Welcome");
    await u.click(screen.getByRole("button", { name: /mark all as read/i }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("button", { name: /mark all as read/i })).not.toBeInTheDocument();
  });
});
