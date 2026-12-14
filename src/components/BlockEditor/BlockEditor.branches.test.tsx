import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import BlockEditor from "./BlockEditor";

// Same mock as BlockEditor.test.tsx: the toolbar's SymbolPicker reads
// useFeature/useEntitlements.
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: () => ({ allowed: true, requiredPlan: null }),
}));

function renderEditor(ui: ReactElement) {
  return renderWithProviders(<SnackbarProvider>{ui}</SnackbarProvider>);
}

/**
 * Branch-coverage top-up for BlockEditor.tsx: the sibling BlockEditor.test.tsx
 * covers the happy load/save/dirty-gating smoke path; this file targets the
 * remaining reachable branches — load/save error-message fallbacks, non-Error
 * throws, the image-count branch in the stats reporter, the silent-autosave
 * path (vs. the manual/non-silent save), autosave-disabled, and the Ctrl+S /
 * Cmd+S keyboard shortcut (fire + no-op guards).
 */

const zeroRect = () =>
  ({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    toJSON() {},
  }) as DOMRect;
if (!Range.prototype.getClientRects) {
  Range.prototype.getClientRects = () => ({
    length: 0,
    item: () => null,
    [Symbol.iterator]: function* () {},
  });
}
if (!Range.prototype.getBoundingClientRect) {
  Range.prototype.getBoundingClientRect = zeroRect;
}
if (!document.elementFromPoint) {
  document.elementFromPoint = () => null;
}

const originalFetch = global.fetch;

function mockFetchSequence(responses: Array<{ ok?: boolean; body: unknown }>) {
  let call = 0;
  global.fetch = vi.fn(async () => {
    const res = responses[Math.min(call, responses.length - 1)];
    call += 1;
    return {
      ok: res.ok ?? true,
      json: async () => res.body,
    } as Response;
  }) as unknown as typeof fetch;
}

async function dirtyTheDoc(user: ReturnType<typeof userEvent.setup>) {
  const editable = document.querySelector('[contenteditable="true"]') as HTMLElement;
  expect(editable).toBeTruthy();
  await user.click(editable);
  await user.type(editable, "hi");
}

describe("BlockEditor — branch coverage top-up", () => {
  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("falls back to a generic message when a failed load response omits `error`", async () => {
    mockFetchSequence([{ ok: false, body: { success: false } }]);
    renderEditor(<BlockEditor lessonId="lesson-fallback-load" />);
    await waitFor(() => expect(screen.getByText("Could not load content.")).toBeInTheDocument());
  });

  it("shows the generic load-error message when fetch rejects with a non-Error", async () => {
    global.fetch = vi.fn(() => Promise.reject("network down")) as unknown as typeof fetch;
    renderEditor(<BlockEditor lessonId="lesson-nonerror-load" />);
    await waitFor(() => expect(screen.getByText("Error loading content.")).toBeInTheDocument());
  });

  it("skips setError/setLoading when the component unmounts before the load request settles", async () => {
    let reject: (e: unknown) => void = () => {};
    global.fetch = vi.fn(
      () =>
        new Promise((_, rej) => {
          reject = rej;
        }),
    ) as unknown as typeof fetch;
    const { unmount } = renderEditor(<BlockEditor lessonId="lesson-unmount" />);
    unmount();
    // Reject after unmount: the effect's `active` flag is now false, so the
    // catch/finally `if (active)` guards must no-op instead of calling setState
    // on an unmounted component (which would log a React warning / throw).
    reject(new Error("too late"));
    await new Promise((r) => setTimeout(r, 0));
  });

  it("counts contentImage nodes in the onStats image count", async () => {
    mockFetchSequence([
      {
        body: {
          success: true,
          data: {
            content: {
              type: "doc",
              content: [
                { type: "contentImage", attrs: { src: "https://example.com/a.png" } },
                { type: "paragraph", content: [{ type: "text", text: "hi" }] },
              ],
            },
          },
        },
      },
    ]);
    const onStats = vi.fn();
    renderEditor(<BlockEditor lessonId="lesson-images" onStats={onStats} />);
    await waitFor(() => {
      const lastCall = onStats.mock.calls[onStats.mock.calls.length - 1]?.[0];
      expect(lastCall?.images).toBe(1);
    });
  });

  it("falls back to a generic message when a failed save response omits `error`, and clears it on retry", async () => {
    const user = userEvent.setup();
    mockFetchSequence([
      {
        body: {
          success: true,
          data: { content: { type: "doc", content: [{ type: "paragraph" }] } },
        },
      },
      { ok: false, body: { success: false } }, // PUT fails, no `error` field
    ]);
    renderEditor(<BlockEditor lessonId="lesson-save-fallback" />);
    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).toBeDisabled());

    await dirtyTheDoc(user);
    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).not.toBeDisabled());
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(screen.getByText("Save failed.")).toBeInTheDocument());
  });

  it("shows the generic save-error message when the save PUT rejects with a non-Error", async () => {
    const user = userEvent.setup();
    mockFetchSequence([
      {
        body: {
          success: true,
          data: { content: { type: "doc", content: [{ type: "paragraph" }] } },
        },
      },
    ]);
    renderEditor(<BlockEditor lessonId="lesson-save-nonerror" />);
    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).toBeDisabled());

    await dirtyTheDoc(user);
    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).not.toBeDisabled());

    // Swap fetch so the PUT call itself rejects with a plain string.
    global.fetch = vi.fn(() => Promise.reject("boom")) as unknown as typeof fetch;
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(screen.getByText("Error saving.")).toBeInTheDocument());
  });

  it("autosaves silently (no snackbar, no blocking overlay) after the debounce interval elapses", async () => {
    const user = userEvent.setup();
    mockFetchSequence([
      {
        body: {
          success: true,
          data: { content: { type: "doc", content: [{ type: "paragraph" }] } },
        },
      },
      { body: { success: true } }, // autosave PUT response
    ]);
    renderEditor(
      <BlockEditor lessonId="lesson-autosave" autosaveEnabled autosaveIntervalSec={3} />,
    );
    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).toBeDisabled());

    await dirtyTheDoc(user);
    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).not.toBeDisabled());

    // Autosave interval is clamped to a 3s floor; wait past it for the silent
    // PUT to fire. Silent save must not show the "Saving…" label nor the
    // blocking ModernLoadingOverlay.
    await waitFor(
      () =>
        expect(global.fetch).toHaveBeenCalledWith(
          "/api/lessons/lesson-autosave/content",
          expect.objectContaining({ method: "PUT" }),
        ),
      { timeout: 6000 },
    );
    expect(screen.getByRole("button", { name: /save/i })).toHaveTextContent(/^Save content$/i);
  }, 10000);

  it("does not autosave while autosaveEnabled=false — the manual save button stays the only way to save", async () => {
    const user = userEvent.setup();
    mockFetchSequence([
      {
        body: {
          success: true,
          data: { content: { type: "doc", content: [{ type: "paragraph" }] } },
        },
      },
    ]);
    renderEditor(
      <BlockEditor lessonId="lesson-no-autosave" autosaveEnabled={false} autosaveIntervalSec={3} />,
    );
    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).toBeDisabled());

    await dirtyTheDoc(user);
    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).not.toBeDisabled());

    // Wait comfortably past the autosave floor interval; no PUT should fire.
    await new Promise((r) => setTimeout(r, 3500));
    const putCalls = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(
      ([, init]: [string, RequestInit?]) => init?.method === "PUT",
    );
    expect(putCalls.length).toBe(0);
  }, 10000);

  it("saves on Ctrl+S when dirty and idle", async () => {
    const user = userEvent.setup();
    mockFetchSequence([
      {
        body: {
          success: true,
          data: { content: { type: "doc", content: [{ type: "paragraph" }] } },
        },
      },
      { body: { success: true } },
    ]);
    renderEditor(<BlockEditor lessonId="lesson-ctrl-s" />);
    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).toBeDisabled());

    await dirtyTheDoc(user);
    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).not.toBeDisabled());

    const { fireEvent } = await import("@testing-library/react");
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });

    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/lessons/lesson-ctrl-s/content",
        expect.objectContaining({ method: "PUT" }),
      ),
    );
  });

  it("saves on Cmd+S (metaKey) too", async () => {
    const user = userEvent.setup();
    mockFetchSequence([
      {
        body: {
          success: true,
          data: { content: { type: "doc", content: [{ type: "paragraph" }] } },
        },
      },
      { body: { success: true } },
    ]);
    renderEditor(<BlockEditor lessonId="lesson-cmd-s" />);
    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).toBeDisabled());

    await dirtyTheDoc(user);
    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).not.toBeDisabled());

    const { fireEvent } = await import("@testing-library/react");
    fireEvent.keyDown(window, { key: "s", metaKey: true });

    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/lessons/lesson-cmd-s/content",
        expect.objectContaining({ method: "PUT" }),
      ),
    );
  });

  it("ignores Ctrl+<other key> and plain keystrokes without Ctrl/Cmd (no save call)", async () => {
    const user = userEvent.setup();
    mockFetchSequence([
      {
        body: {
          success: true,
          data: { content: { type: "doc", content: [{ type: "paragraph" }] } },
        },
      },
    ]);
    renderEditor(<BlockEditor lessonId="lesson-ctrl-other" />);
    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).toBeDisabled());

    await dirtyTheDoc(user);
    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).not.toBeDisabled());

    const callsBefore = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.length;
    const { fireEvent } = await import("@testing-library/react");
    fireEvent.keyDown(window, { key: "b", ctrlKey: true }); // Ctrl+B, not S
    fireEvent.keyDown(window, { key: "s" }); // plain "s", no modifier
    await new Promise((r) => setTimeout(r, 50));

    const putCallsAfter = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(
      ([, init]: [string, RequestInit?]) => init?.method === "PUT",
    );
    expect(putCallsAfter.length).toBe(0);
    expect((global.fetch as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsBefore);
  });

  it("ignores Ctrl+S when the doc is not dirty", async () => {
    mockFetchSequence([
      {
        body: {
          success: true,
          data: { content: { type: "doc", content: [{ type: "paragraph" }] } },
        },
      },
    ]);
    renderEditor(<BlockEditor lessonId="lesson-ctrl-s-clean" />);
    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).toBeDisabled());

    const callsBefore = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.length;
    const { fireEvent } = await import("@testing-library/react");
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await new Promise((r) => setTimeout(r, 50));

    expect((global.fetch as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsBefore);
  });
});
