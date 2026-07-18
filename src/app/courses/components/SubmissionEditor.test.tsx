import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../test/render";
import SubmissionEditor from "./SubmissionEditor";

// jsdom's Range doesn't implement getClientRects/getBoundingClientRect, which
// ProseMirror calls to scroll the selection into view on every transaction —
// without these, a toolbar command throws asynchronously after the test body.
if (!Range.prototype.getClientRects) {
  Range.prototype.getClientRects = () =>
    ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }) as unknown as DOMRectList;
}
if (!Range.prototype.getBoundingClientRect) {
  Range.prototype.getBoundingClientRect = () =>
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
}

/**
 * SubmissionEditor is a controlled Tiptap editor for assignment submissions.
 * Two modes fork behaviour: editable (toolbar shown, content mutable, onChange
 * fires) vs disabled/read-only (no toolbar, contenteditable off). We assert the
 * observable output of each mode rather than internals.
 */

const doc = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Hello submission" }] }],
};

afterEach(() => vi.restoreAllMocks());

describe("SubmissionEditor", () => {
  it("renders the initial content", async () => {
    renderWithProviders(<SubmissionEditor initialContent={doc} onChange={vi.fn()} />);
    expect(await screen.findByText("Hello submission")).toBeInTheDocument();
  });

  it("shows the formatting toolbar and an editable surface when not disabled", async () => {
    const { container } = renderWithProviders(
      <SubmissionEditor initialContent={doc} onChange={vi.fn()} />,
    );
    await screen.findByText("Hello submission");
    // bold, italic, bulletList, orderedList, blockquote → 5 icon buttons.
    expect(screen.getAllByRole("button")).toHaveLength(5);
    const surface = container.querySelector(".ProseMirror");
    expect(surface).toHaveAttribute("contenteditable", "true");
  });

  it("hides the toolbar and locks the surface when disabled (read-only)", async () => {
    const { container } = renderWithProviders(
      <SubmissionEditor initialContent={doc} onChange={vi.fn()} disabled />,
    );
    await waitFor(() => expect(container.querySelector(".ProseMirror")).toBeInTheDocument());
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(container.querySelector(".ProseMirror")).toHaveAttribute("contenteditable", "false");
  });

  it("emits the updated ProseMirror JSON when the content changes", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<SubmissionEditor initialContent={doc} onChange={onChange} />);
    await screen.findByText("Hello submission");
    // Blockquote button is the 5th toolbar control; toggling it wraps the
    // paragraph → a real document change → onChange fires with new JSON.
    const buttons = screen.getAllByRole("button");
    await user.click(buttons[4]);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const lastArg = onChange.mock.calls.at(-1)![0];
    expect(JSON.stringify(lastArg)).toContain("blockquote");
  });

  it("re-enables editing when the disabled prop flips to false", async () => {
    const { container, rerender } = renderWithProviders(
      <SubmissionEditor initialContent={doc} onChange={vi.fn()} disabled />,
    );
    await waitFor(() =>
      expect(container.querySelector(".ProseMirror")).toHaveAttribute("contenteditable", "false"),
    );
    rerender(<SubmissionEditor initialContent={doc} onChange={vi.fn()} disabled={false} />);
    await waitFor(() =>
      expect(container.querySelector(".ProseMirror")).toHaveAttribute("contenteditable", "true"),
    );
  });
});
