import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { fireEvent, renderWithProviders, screen } from "../../../../../test/render";
import type { AttentionRow } from "./AttentionItemRow";
import AttentionItemRow from "./AttentionItemRow";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push, refresh }) }));

const apiFetch = vi.fn();
vi.mock("@/lib/api-fetch", () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));

const snackbar = { error: vi.fn() };
// Keep the real providers (renderWithProviders mounts them) and stub only the hook.
vi.mock("@/contexts/SnackbarContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/contexts/SnackbarContext")>();
  return { ...actual, useSnackbar: () => snackbar };
});
vi.mock("@/contexts/LocaleContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/contexts/LocaleContext")>();
  return { ...actual, useTranslation: () => ({ t: (k: string) => k, locale: "en" }) };
});

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
  apiFetch.mockReset();
  snackbar.error.mockReset();
});

const row = (over: Partial<AttentionRow> = {}): AttentionRow => ({
  kind: "INTEGRITY",
  courseId: "c1",
  courseTitle: "English",
  lessonId: "l2",
  lessonTitle: "Midterm",
  count: 2,
  awayCount: 3,
  copyCount: 1,
  attemptIds: ["a1", "a2"],
  ...over,
});

describe("AttentionItemRow — mark as reviewed", () => {
  it("marks an INTEGRITY row reviewed without navigating into it", async () => {
    apiFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { reviewed: 3 } }),
    });
    renderWithProviders(<AttentionItemRow row={row()} />, { locale: "en" });

    fireEvent.click(screen.getByRole("button", { name: "teach.hub.attention.markAllReviewed" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(apiFetch).toHaveBeenCalledWith("/api/lessons/l2/integrity-review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: expect.any(String),
    });
    const [, init] = (apiFetch.mock.calls as unknown as [string, { body: string }][])[0];
    expect(JSON.parse(init.body)).toEqual({ attemptIds: ["a1", "a2"] });
    // stopPropagation: the row itself must NOT open the gradebook.
    expect(push).not.toHaveBeenCalled();
  });

  it("offers no review button on an OVERDUE row", () => {
    renderWithProviders(
      <AttentionItemRow
        row={row({ kind: "OVERDUE", dueAt: "2020-01-01T00:00:00.000Z", totalStudents: 18 })}
      />,
      { locale: "en" },
    );
    expect(
      screen.queryByRole("button", { name: "teach.hub.attention.markAllReviewed" }),
    ).not.toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("offers no review button on an INTEGRITY row without attempt ids", () => {
    renderWithProviders(<AttentionItemRow row={row({ attemptIds: [] })} />, { locale: "en" });
    expect(
      screen.queryByRole("button", { name: "teach.hub.attention.markAllReviewed" }),
    ).not.toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("falls back to the network error message when the POST fails", async () => {
    apiFetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ success: false, error: "boom" }),
    });
    renderWithProviders(<AttentionItemRow row={row()} />, { locale: "en" });

    fireEvent.click(screen.getByRole("button", { name: "teach.hub.attention.markAllReviewed" }));

    await waitFor(() => expect(snackbar.error).toHaveBeenCalledWith("errors.network"));
    expect(refresh).not.toHaveBeenCalled();
  });
});
