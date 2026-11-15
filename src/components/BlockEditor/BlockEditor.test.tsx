import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import BlockEditor from "./BlockEditor";

// The Tiptap toolbar's SymbolPicker reads useFeature/useEntitlements — mock
// the context rather than wiring a real EntitlementProvider (same pattern as
// QuizEditor.test.tsx).
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: () => ({ allowed: true, requiredPlan: null }),
}));

// renderWithProviders doesn't include SnackbarProvider; BlockEditor calls
// useSnackbar() internally, so wrap it here.
function renderEditor(ui: ReactElement) {
  return renderWithProviders(<SnackbarProvider>{ui}</SnackbarProvider>);
}

/**
 * BlockEditor mounts a real Tiptap `useEditor` instance via `EditorContent`.
 * Full Tiptap mounting under jsdom is known to be fragile/heavy, so this suite
 * stays a best-effort smoke pass: it verifies the fetch-load → render → save
 * lifecycle and the dirty/save-button gating, without deeply exercising every
 * NodeView (those are covered by ImageNode.test.tsx / MathNode.test.tsx /
 * renderDoc.test.tsx / Toolbar.test.tsx instead).
 */

// jsdom's Range doesn't implement getClientRects/getBoundingClientRect, which
// ProseMirror calls to scroll the selection into view (and to hit-test
// mousedown coordinates) on every real DOM-input transaction — typing into
// contenteditable throws mid-test without these.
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
// ProseMirror's mousedown handler hit-tests via document.elementFromPoint,
// which jsdom also doesn't implement — without a stub, userEvent.click on
// the contenteditable throws asynchronously after the test body returns.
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

describe("BlockEditor", () => {
  beforeEach(() => {
    mockFetchSequence([{ body: { success: true, data: { content: null } } }]);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("loads content and renders the editor once fetch resolves", async () => {
    renderEditor(<BlockEditor lessonId="lesson-1" />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalledWith("/api/lessons/lesson-1/content"));
    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).toBeDisabled());
  });

  it("shows an error alert when the load request fails", async () => {
    mockFetchSequence([{ ok: false, body: { success: false, error: "boom" } }]);
    renderEditor(<BlockEditor lessonId="lesson-2" />);
    await waitFor(() => expect(screen.getByText("boom")).toBeInTheDocument());
  });

  it("reports word/image stats via onStats after load", async () => {
    mockFetchSequence([
      {
        body: {
          success: true,
          data: {
            content: {
              type: "doc",
              content: [{ type: "paragraph", content: [{ type: "text", text: "hello world" }] }],
            },
          },
        },
      },
    ]);
    const onStats = vi.fn();
    renderEditor(<BlockEditor lessonId="lesson-3" onStats={onStats} />);
    await waitFor(() => expect(onStats).toHaveBeenCalled());
    const lastCall = onStats.mock.calls[onStats.mock.calls.length - 1][0];
    expect(lastCall.words).toBeGreaterThanOrEqual(0);
  });

  // ── Thùng rác media (spec 2026-08-08 §5.4) ────────────────────────────────
  it("dán nhãn ảnh đang ở thùng rác mà VẪN giữ ảnh — giáo viên phải thấy mình sắp mất gì", async () => {
    mockFetchSequence([
      {
        body: {
          success: true,
          data: {
            content: {
              type: "doc",
              content: [{ type: "contentImage", attrs: { src: "https://x/a.png" } }],
            },
            trashedMedia: ["https://x/a.png"],
          },
        },
      },
    ]);
    const { container } = renderEditor(<BlockEditor lessonId="lesson-trash" />);

    await waitFor(() =>
      expect(screen.getByText("This image is in the trash — learners cannot see it.")),
    );
    // Bề mặt editor KHÔNG ẩn ảnh (đó là việc của player).
    expect(container.querySelector('img[src="https://x/a.png"]')).not.toBeNull();
  });

  it("ảnh không ở thùng rác ⇒ không nhãn", async () => {
    mockFetchSequence([
      {
        body: {
          success: true,
          data: {
            content: {
              type: "doc",
              content: [{ type: "contentImage", attrs: { src: "https://x/a.png" } }],
            },
            trashedMedia: [],
          },
        },
      },
    ]);
    const { container } = renderEditor(<BlockEditor lessonId="lesson-ok" />);

    await waitFor(() =>
      expect(container.querySelector('img[src="https://x/a.png"]')).not.toBeNull(),
    );
    expect(
      screen.queryByText("This image is in the trash — learners cannot see it."),
    ).not.toBeInTheDocument();
  });

  it("enables the save button once the doc becomes dirty, and saves on click", async () => {
    const user = userEvent.setup();
    mockFetchSequence([
      {
        body: {
          success: true,
          data: { content: { type: "doc", content: [{ type: "paragraph" }] } },
        },
      },
      { body: { success: true } }, // PUT save response
    ]);
    const onDirtyChange = vi.fn();
    renderEditor(<BlockEditor lessonId="lesson-4" onDirtyChange={onDirtyChange} />);

    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).toBeDisabled());

    // Directly type into the ProseMirror content to dirty the doc.
    const editable = document.querySelector('[contenteditable="true"]') as HTMLElement;
    expect(editable).toBeTruthy();
    await user.click(editable);
    await user.type(editable, "hi");

    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).not.toBeDisabled());
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/lessons/lesson-4/content",
        expect.objectContaining({ method: "PUT" }),
      ),
    );
  });

  it("displays savedAt as HH:mm without seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-11-14T09:05:47"));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    mockFetchSequence([
      {
        body: {
          success: true,
          data: { content: { type: "doc", content: [{ type: "paragraph" }] } },
        },
      },
      { body: { success: true } },
    ]);
    renderEditor(<BlockEditor lessonId="lesson-5" />);

    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).toBeDisabled());
    const editable = document.querySelector('[contenteditable="true"]') as HTMLElement;
    await user.click(editable);
    await user.type(editable, "hi");

    await waitFor(() => expect(screen.getByRole("button", { name: /save/i })).not.toBeDisabled());
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(screen.getByText(/09:05/)).toBeInTheDocument();
    });
    expect(screen.queryByText(/09:05:47/)).not.toBeInTheDocument();
    vi.useRealTimers();
  });
});
