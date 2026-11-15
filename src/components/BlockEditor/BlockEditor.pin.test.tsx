import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import BlockEditor from "./BlockEditor";

vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: () => ({ allowed: true, requiredPlan: null }),
}));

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

function renderEditor(ui: ReactElement) {
  return renderWithProviders(<SnackbarProvider>{ui}</SnackbarProvider>, { locale: "en" });
}

// Helpers grouped at top so Task 6 only updates these if chrome changes.
async function saveContent(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /save/i }));
}

function getEditorTextbox() {
  return screen.getByRole("textbox");
}

function mockFetchSequence(responses: Array<{ ok?: boolean; body: unknown }>) {
  let call = 0;
  const fn = vi.fn(async () => {
    const res = responses[Math.min(call, responses.length - 1)];
    call += 1;
    return {
      ok: res.ok ?? true,
      json: async () => res.body,
    } as Response;
  });
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

describe("BlockEditor pin tests", () => {
  beforeEach(() => {
    mockFetchSequence([{ body: { success: true, data: { content: null } } }]);
  });

  afterEach(() => {
    vi.useRealTimers();
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("Ctrl+S when dirty sends PUT /api/lessons/{id}/content", async () => {
    const user = userEvent.setup();
    const fetchMock = mockFetchSequence([
      { body: { success: true, data: { content: null } } },
      { body: { success: true, data: {} } },
    ]);

    renderEditor(<BlockEditor lessonId="lesson-pin-1" autosaveEnabled={false} />);
    await waitFor(() => expect(getEditorTextbox()).toBeInTheDocument());

    await user.click(getEditorTextbox());
    await user.type(getEditorTextbox(), "Hello world");

    fireEvent.keyDown(window, { key: "s", ctrlKey: true });

    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === "/api/lessons/lesson-pin-1/content" &&
          (init as RequestInit | undefined)?.method === "PUT",
      );
      expect(putCall).toBeDefined();
    });
  });

  it("autosave after interval sends PUT without showing a success toast", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const fetchMock = mockFetchSequence([
      { body: { success: true, data: { content: null } } },
      { body: { success: true, data: {} } },
    ]);

    renderEditor(
      <BlockEditor lessonId="lesson-pin-2" autosaveEnabled={true} autosaveIntervalSec={10} />,
    );
    await waitFor(() => expect(getEditorTextbox()).toBeInTheDocument());

    await user.click(getEditorTextbox());
    await user.type(getEditorTextbox(), "Autosave text");

    await act(async () => {
      vi.advanceTimersByTime(10_500);
    });

    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === "/api/lessons/lesson-pin-2/content" &&
          (init as RequestInit | undefined)?.method === "PUT",
      );
      expect(putCall).toBeDefined();
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("clicking Save button sends PUT and shows success toast", async () => {
    const user = userEvent.setup();
    const fetchMock = mockFetchSequence([
      { body: { success: true, data: { content: null } } },
      { body: { success: true, data: {} } },
    ]);

    renderEditor(<BlockEditor lessonId="lesson-pin-3" autosaveEnabled={false} />);
    await waitFor(() => expect(getEditorTextbox()).toBeInTheDocument());

    await user.click(getEditorTextbox());
    await user.type(getEditorTextbox(), "Manual save");

    await saveContent(user);

    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === "/api/lessons/lesson-pin-3/content" &&
          (init as RequestInit | undefined)?.method === "PUT",
      );
      expect(putCall).toBeDefined();
    });
    await waitFor(() => expect(screen.getByText(/content saved/i)).toBeInTheDocument());
  });

  it("shows error and keeps editor content when save fails", async () => {
    const user = userEvent.setup();
    mockFetchSequence([
      { body: { success: true, data: { content: null } } },
      { ok: false, body: { success: false, error: "Network save failed" } },
    ]);

    renderEditor(<BlockEditor lessonId="lesson-pin-4" autosaveEnabled={false} />);
    await waitFor(() => expect(getEditorTextbox()).toBeInTheDocument());

    await user.click(getEditorTextbox());
    await user.type(getEditorTextbox(), "Keep this text");

    await saveContent(user);

    await waitFor(() => expect(screen.getByText("Network save failed")).toBeInTheDocument());
    expect(getEditorTextbox()).toHaveTextContent("Keep this text");
  });
});
