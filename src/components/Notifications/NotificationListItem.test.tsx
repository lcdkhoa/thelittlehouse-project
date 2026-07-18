import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import NotificationListItem, { type NotificationItem } from "./NotificationListItem";

/**
 * NotificationListItem — the shared inbox row (header bell + full inbox). Behavior
 * forks on read/unread, on whether a dismiss affordance is wired, and on the
 * active locale for the relative timestamp. We assert the observable output of
 * each branch and that dismiss does not also trigger the row's open handler.
 */
function makeItem(overrides: Partial<NotificationItem> = {}): NotificationItem {
  return {
    id: "n1",
    type: "COURSE",
    title: "New announcement",
    body: "Your teacher posted an update.",
    ctaUrl: "/courses/x",
    // ~5 minutes ago so the relative-time string is stable-ish.
    publishAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
    read: false,
    ...overrides,
  };
}

describe("<NotificationListItem />", () => {
  it("renders the title + body for both read and unread items", () => {
    const { rerender } = renderWithProviders(
      <NotificationListItem item={makeItem({ read: false })} onClick={vi.fn()} />,
    );
    expect(screen.getByText("New announcement")).toBeInTheDocument();
    expect(screen.getByText("Your teacher posted an update.")).toBeInTheDocument();

    rerender(<NotificationListItem item={makeItem({ read: true })} onClick={vi.fn()} />);
    expect(screen.getByText("New announcement")).toBeInTheDocument();
  });

  it("fires onClick when the row is activated", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderWithProviders(<NotificationListItem item={makeItem()} onClick={onClick} />);
    await user.click(screen.getByText("New announcement"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("shows a dismiss button that fires onDismiss WITHOUT opening the row", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const onDismiss = vi.fn();
    renderWithProviders(
      <NotificationListItem item={makeItem()} onClick={onClick} onDismiss={onDismiss} />,
    );
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    // stopPropagation: dismissing must not also open the notification.
    expect(onClick).not.toHaveBeenCalled();
  });

  it("omits the dismiss affordance when onDismiss is not provided", () => {
    renderWithProviders(<NotificationListItem item={makeItem()} onClick={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Dismiss" })).not.toBeInTheDocument();
  });

  it("localizes the relative timestamp (en → 'ago', vi → 'trước')", () => {
    const { unmount } = renderWithProviders(
      <NotificationListItem item={makeItem()} onClick={vi.fn()} />,
      { locale: "en" },
    );
    expect(screen.getByText(/ago$/)).toBeInTheDocument();
    unmount();

    renderWithProviders(<NotificationListItem item={makeItem()} onClick={vi.fn()} />, {
      locale: "vi",
    });
    expect(screen.getByText(/trước$/)).toBeInTheDocument();
    expect(screen.queryByText(/ago$/)).not.toBeInTheDocument();
  });
});
