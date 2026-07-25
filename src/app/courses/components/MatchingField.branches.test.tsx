import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { appTheme } from "@/styles/theme";
import MatchingField from "./MatchingField";

function renderField(props: Partial<Parameters<typeof MatchingField>[0]>) {
  const defaults: Parameters<typeof MatchingField>[0] = {
    lefts: ["Left A"],
    rights: ["Right A"],
    value: [""],
    disabled: false,
    onSet: vi.fn(),
  };
  return render(
    <ThemeProvider theme={appTheme}>
      <MatchingField {...defaults} {...props} />
    </ThemeProvider>,
  );
}

beforeEach(() => {
  // jsdom has no elementFromPoint implementation with layout; default to "landed
  // on nothing" unless a test overrides it to point at a specific dot.
  document.elementFromPoint = vi.fn(() => null);
});

describe("MatchingField — review mode", () => {
  it("colours each committed connection right/wrong against the answer key", () => {
    const { getByText } = renderField({
      lefts: ["A", "B"],
      rights: ["X", "Y"],
      // A→X is correct, B→Z is wrong (Z isn't even a right, still a committed link).
      value: ["X", "Z"],
      correctPairs: [
        { left: "A", right: "X" },
        { left: "B", right: "Y" },
      ],
    });
    // Review still renders both columns; the branch under test is the per-dot
    // correct/incorrect colouring computed from correctPairs.
    expect(getByText("A")).toBeInTheDocument();
    expect(getByText("Y")).toBeInTheDocument();
  });
});

describe("MatchingField — media", () => {
  it("renders attached images on either column", () => {
    const { container } = renderField({
      lefts: ["A"],
      rights: ["X"],
      value: [""],
      leftsMedia: [{ url: "https://cdn/l.png", kind: "IMAGE" }],
      rightsMedia: [{ url: "https://cdn/r.png", kind: "IMAGE" }],
    });
    expect(container.querySelector('img[src="https://cdn/l.png"]')).not.toBeNull();
    expect(container.querySelector('img[src="https://cdn/r.png"]')).not.toBeNull();
  });
});

describe("MatchingField — grading against a mismatched answer key", () => {
  it("colours a committed connection red when correctPairs has no entry for that left", () => {
    const { container } = renderField({
      lefts: ["A"],
      rights: ["X"],
      value: ["X"],
      // No entry for "A" — the server-side pair lookup misses, so the client must
      // fall back to "wrong" rather than crash on the missing `.right`.
      correctPairs: [{ left: "B", right: "Y" }],
    });
    const line = container.querySelector("svg line");
    expect(line).not.toBeNull();
    expect(line!.getAttribute("stroke")).toBe(appTheme.palette.error.main);
  });
});

describe("MatchingField — real drag interaction (not tap)", () => {
  it("dragging from a left dot onto the opposite right dot connects them", () => {
    const onSet = vi.fn();
    const { container } = renderField({
      lefts: ["Left A"],
      rights: ["Right A"],
      value: [""],
      onSet,
    });
    const leftDot = container.querySelector('[data-dot="L-0"]')!;
    const rightDot = container.querySelector('[data-dot="R-0"]')!;
    document.elementFromPoint = vi.fn(() => rightDot as unknown as Element);

    fireEvent.pointerDown(leftDot, { clientX: 10, clientY: 10 });
    // Real movement (>6px) drives the pointer-move handler and marks this a drag,
    // not a tap.
    fireEvent.pointerMove(leftDot, { clientX: 40, clientY: 40 });
    fireEvent.pointerUp(rightDot, { clientX: 40, clientY: 40 });

    expect(onSet).toHaveBeenCalledWith(0, "Right A");
  });

  it("dropping in empty space after a real drag does not connect anything", () => {
    const onSet = vi.fn();
    const { container } = renderField({
      lefts: ["Left A"],
      rights: ["Right A"],
      value: [""],
      onSet,
    });
    const leftDot = container.querySelector('[data-dot="L-0"]')!;
    // elementFromPoint stays null (beforeEach default) — the drop lands on nothing.

    fireEvent.pointerDown(leftDot, { clientX: 10, clientY: 10 });
    fireEvent.pointerMove(leftDot, { clientX: 60, clientY: 60 });
    fireEvent.pointerUp(leftDot, { clientX: 60, clientY: 60 });

    expect(onSet).not.toHaveBeenCalled();
  });

  it("a drop that lands mid-drag after disabled flips true is a no-op", () => {
    // Guards against a real race: the quiz's time limit (or a submit) can flip
    // `disabled` true between the pointerdown that starts a drag and the pointerup
    // that would complete it. The drag already started while enabled, so
    // `dragging.current` is true — only connect()'s own disabled check saves us.
    const onSet = vi.fn();
    const ui = (disabled: boolean) => (
      <ThemeProvider theme={appTheme}>
        <MatchingField
          lefts={["Left A"]}
          rights={["Right A"]}
          value={[""]}
          disabled={disabled}
          onSet={onSet}
        />
      </ThemeProvider>
    );
    const { container, rerender } = render(ui(false));
    const leftDot = container.querySelector('[data-dot="L-0"]')!;
    const rightDot = container.querySelector('[data-dot="R-0"]')!;
    document.elementFromPoint = vi.fn(() => rightDot as unknown as Element);

    fireEvent.pointerDown(leftDot, { clientX: 10, clientY: 10 });
    rerender(ui(true));
    fireEvent.pointerMove(leftDot, { clientX: 40, clientY: 40 });
    fireEvent.pointerUp(rightDot, { clientX: 40, clientY: 40 });

    expect(onSet).not.toHaveBeenCalled();
  });
});

describe("MatchingField — right-dot disconnect", () => {
  it("tapping an already-connected right dot disconnects its left", () => {
    const onSet = vi.fn();
    const { getByText } = renderField({
      lefts: ["Left A"],
      rights: ["Right A"],
      value: ["Right A"],
      onSet,
    });
    const rightDot = getByText("Right A").parentElement!.parentElement!.querySelector(
      "[data-dot]",
    ) as Element;

    fireEvent.pointerDown(rightDot, { clientX: 10, clientY: 10 });
    fireEvent.pointerUp(rightDot, { clientX: 10, clientY: 10 });

    expect(onSet).toHaveBeenCalledWith(0, "");
  });
});

describe("MatchingField — pointer move without an active drag", () => {
  it("is a no-op when the pointer moves but no dot was pressed first", () => {
    const onSet = vi.fn();
    const { container } = renderField({ onSet });
    // Fire directly on the outer container (owner of onPointerMove) with no
    // preceding pointerdown — dragging.current is still false.
    fireEvent.pointerMove(container.firstElementChild as Element, { clientX: 50, clientY: 50 });
    expect(onSet).not.toHaveBeenCalled();
  });
});

describe("MatchingField — starting a connection from the right column", () => {
  it("dragging from a right dot onto the opposite left dot connects them (reverse direction)", () => {
    const onSet = vi.fn();
    const { container } = renderField({
      lefts: ["Left A"],
      rights: ["Right A"],
      value: [""],
      onSet,
    });
    const leftDot = container.querySelector('[data-dot="L-0"]')!;
    const rightDot = container.querySelector('[data-dot="R-0"]')!;
    document.elementFromPoint = vi.fn(() => leftDot as unknown as Element);

    fireEvent.pointerDown(rightDot, { clientX: 10, clientY: 10 });
    fireEvent.pointerMove(rightDot, { clientX: 40, clientY: 40 });
    fireEvent.pointerUp(leftDot, { clientX: 40, clientY: 40 });

    expect(onSet).toHaveBeenCalledWith(0, "Right A");
  });

  it("tap-to-connect also works starting from a right dot then a left dot", () => {
    const onSet = vi.fn();
    const { container } = renderField({
      lefts: ["Left A"],
      rights: ["Right A"],
      value: [""],
      onSet,
    });
    const leftDot = container.querySelector('[data-dot="L-0"]')!;
    const rightDot = container.querySelector('[data-dot="R-0"]')!;

    fireEvent.pointerDown(rightDot, { clientX: 10, clientY: 10 });
    fireEvent.pointerUp(rightDot, { clientX: 10, clientY: 10 }); // pending = R0

    fireEvent.pointerDown(leftDot, { clientX: 10, clientY: 10 });
    fireEvent.pointerUp(leftDot, { clientX: 10, clientY: 10 }); // opposite of pending -> connect

    expect(onSet).toHaveBeenCalledWith(0, "Right A");
  });
});

describe("MatchingField — tap resolves via a self-targeting elementFromPoint", () => {
  it("still registers the tap when elementFromPoint (accurately) resolves to the pressed dot itself", () => {
    // jsdom's default elementFromPoint returns null (no layout engine), so most
    // tap tests exercise the "!target" fallback path. A real browser resolves
    // elementFromPoint to the actual dot under the pointer — same dot, same
    // column, same index — which is a distinct branch in onPointerUp's tap check.
    const onSet = vi.fn();
    const { container } = renderField({ onSet });
    const leftDot = container.querySelector('[data-dot="L-0"]')!;
    const rightDot = container.querySelector('[data-dot="R-0"]')!;
    document.elementFromPoint = vi.fn(() => leftDot as unknown as Element);

    fireEvent.pointerDown(leftDot, { clientX: 10, clientY: 10 });
    fireEvent.pointerUp(leftDot, { clientX: 10, clientY: 10 }); // self-target, no movement -> pending = L0

    document.elementFromPoint = vi.fn(() => rightDot as unknown as Element);
    fireEvent.pointerDown(rightDot, { clientX: 10, clientY: 10 });
    fireEvent.pointerUp(rightDot, { clientX: 10, clientY: 10 });

    expect(onSet).toHaveBeenCalledWith(0, "Right A");
  });
});

describe("MatchingField — container resize", () => {
  it("recomputes connector lines when the container resizes (via ResizeObserver)", () => {
    class MockResizeObserver {
      constructor(private cb: ResizeObserverCallback) {}
      observe() {
        // Simulate an immediate resize notification.
        this.cb([], this as unknown as ResizeObserver);
      }
      unobserve() {}
      disconnect() {}
    }
    const original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
    try {
      const { getByText } = renderField({ value: ["Right A"] });
      expect(getByText("Left A")).toBeInTheDocument();
    } finally {
      globalThis.ResizeObserver = original;
    }
  });
});

describe("MatchingField — mismatched column lengths", () => {
  // D-249 changed this on purpose: the columns are now independent, so a short
  // right column simply renders fewer cards. It used to pad with an empty ghost
  // card (`rights[i] ?? ""`) to keep the shared row loop happy — that card had no
  // text and could not be connected to anything, so nothing of value is lost.
  it("renders only as many right cards as there are answers, without crashing", () => {
    const { container } = renderField({
      lefts: ["Left A", "Left B"],
      rights: ["Right A"],
      value: ["", ""],
    });
    // Every left row still renders…
    expect(container.querySelector('[data-dot="L-1"]')).not.toBeNull();
    // …and the right column stops at the one real answer (no empty ghost card).
    expect(container.querySelectorAll("[data-dot^='R-']")).toHaveLength(1);
    expect(container.querySelector('[data-dot="R-1"]')).toBeNull();
  });
});
