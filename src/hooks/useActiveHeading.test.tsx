import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { useActiveHeading } from "./useActiveHeading";

type ObserverCallback = (entries: IntersectionObserverEntry[]) => void;

let callbacks: ObserverCallback[] = [];

beforeEach(() => {
  callbacks = [];
  class FakeIntersectionObserver {
    constructor(callback: ObserverCallback) {
      callbacks.push(callback);
    }
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
  }
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});

afterEach(() => {
  document.querySelectorAll("h2").forEach((el) => el.remove());
});

function Probe({ ids }: { ids: string[] }) {
  const active = useActiveHeading(ids);
  return <span data-testid="active">{active}</span>;
}

function entry(id: string, top: number, isIntersecting: boolean) {
  return {
    target: { id } as Element,
    isIntersecting,
    boundingClientRect: { top } as DOMRect,
  } as IntersectionObserverEntry;
}

describe("useActiveHeading", () => {
  it("starts with no active heading", () => {
    render(<Probe ids={["a", "b"]} />);
    expect(screen.getByTestId("active")).toHaveTextContent("");
  });

  it("reports the topmost intersecting heading", () => {
    document.body.innerHTML = '<h2 id="a"></h2><h2 id="b"></h2>';
    render(<Probe ids={["a", "b"]} />);

    act(() => callbacks[0]([entry("b", 200, true), entry("a", 40, true)]));

    expect(screen.getByTestId("active")).toHaveTextContent("a");
  });

  it("ignores entries that left the viewport", () => {
    document.body.innerHTML = '<h2 id="a"></h2><h2 id="b"></h2>';
    render(<Probe ids={["a", "b"]} />);

    act(() => callbacks[0]([entry("a", -100, false), entry("b", 120, true)]));

    expect(screen.getByTestId("active")).toHaveTextContent("b");
  });

  it("keeps a heading active when it leaves the band through the top (reader scrolled down into its body)", () => {
    document.body.innerHTML = '<h2 id="a"></h2><h2 id="b"></h2>';
    render(<Probe ids={["a", "b"]} />);

    // "a" becomes active while intersecting.
    act(() => callbacks[0]([entry("a", 40, true)]));
    expect(screen.getByTestId("active")).toHaveTextContent("a");

    // "a" leaves the band alone through the top edge (top < 90px) — the
    // reader scrolled down past it, into its section body. Long sections
    // with full-width screenshots routinely leave nothing in the ~250px
    // band for most of the time spent reading a section, so the heading
    // must stay active rather than clear — a highlight that blinks off
    // while you read is worse than the staleness bug this replaced.
    act(() => callbacks[0]([entry("a", -120, false)]));

    expect(screen.getByTestId("active")).toHaveTextContent("a");
  });

  it("clears the active heading when it leaves the band through the bottom (reader scrolled above the first heading)", () => {
    document.body.innerHTML = '<h2 id="a"></h2><h2 id="b"></h2>';
    render(<Probe ids={["a", "b"]} />);

    act(() => callbacks[0]([entry("a", 40, true)]));
    expect(screen.getByTestId("active")).toHaveTextContent("a");

    // "a" leaves the band through the bottom edge (top >= 90px, not the
    // top) — the reader scrolled back *up* past it, above the first
    // heading. There's no earlier section to fall back on, so nothing
    // should be active.
    act(() => callbacks[0]([entry("a", 150, false)]));

    expect(screen.getByTestId("active")).not.toHaveTextContent("a");
    expect(screen.getByTestId("active")).toHaveTextContent("");
  });

  it("falls back to the previous heading when scrolling up out of the current section, back into the previous one's body", () => {
    document.body.innerHTML = '<h2 id="a"></h2><h2 id="b"></h2>';
    render(<Probe ids={["a", "b"]} />);

    // Reader scrolls down: "a" passes through the top of the band, "b"
    // enters and becomes active.
    act(() => callbacks[0]([entry("a", 40, true)]));
    act(() => callbacks[0]([entry("a", -120, false), entry("b", 40, true)]));
    expect(screen.getByTestId("active")).toHaveTextContent("b");

    // Reader scrolls back up: "b" leaves the band through the bottom (not
    // yet reached again). "a" wasn't touched in this batch, but its
    // last-known state — passed through the top earlier — still stands, so
    // it's the section whose body the reader is back in. "a" must win, not
    // "b".
    act(() => callbacks[0]([entry("b", 150, false)]));

    expect(screen.getByTestId("active")).toHaveTextContent("a");
  });

  it("keeps a still-intersecting higher heading active when a lower heading enters alone", () => {
    document.body.innerHTML = '<h2 id="a"></h2><h2 id="b"></h2><h2 id="c"></h2>';
    render(<Probe ids={["a", "b", "c"]} />);

    // "a" and "b" are both intersecting; "a" is topmost and becomes active.
    act(() => callbacks[0]([entry("a", 40, true), entry("b", 200, true)]));
    expect(screen.getByTestId("active")).toHaveTextContent("a");

    // "c" enters the band alone. "a" wasn't touched in this batch (its
    // intersection state didn't change) so it's absent from the entries, but
    // it's still intersecting and still topmost — it must remain active
    // rather than losing out to "c" just because "c" is the only entry in
    // this batch.
    act(() => callbacks[0]([entry("c", 300, true)]));

    expect(screen.getByTestId("active")).toHaveTextContent("a");
  });

  it("prefers the more recently passed heading, not the one whose rect happened to overshoot less (repro: a faster scroll gives a later heading a larger overshoot)", () => {
    document.body.innerHTML = '<h2 id="a"></h2><h2 id="b"></h2>';
    render(<Probe ids={["a", "b"]} />);

    // "a" passes through the top of the band with a small overshoot.
    act(() => callbacks[0]([entry("a", -2, false)]));
    expect(screen.getByTestId("active")).toHaveTextContent("a");

    // Later, "b" also passes through the top, but with a *larger* overshoot
    // (e.g. the reader happened to be scrolling faster at that moment) — its
    // rect.top (-25) is more negative than "a"'s ever was (-2). A tie-break
    // that compares those two rects would wrongly keep "a" active. "b" was
    // passed later, and document order says so unambiguously: "b" must win.
    act(() => callbacks[0]([entry("b", -25, false)]));

    expect(screen.getByTestId("active")).toHaveTextContent("b");
  });

  it("orders by DOM position, not by the order ids were passed in, when picking among passed headings", () => {
    document.body.innerHTML = '<h2 id="a"></h2><h2 id="b"></h2><h2 id="c"></h2>';
    // ids deliberately reversed relative to document order.
    render(<Probe ids={["c", "b", "a"]} />);

    // "a" and "b" both pass through the top of the band; "b" (later in the
    // document) is the section the reader is actually inside. If the
    // implementation mistakenly ordered by the `ids` array instead of the
    // DOM, it would pick "a" here (last in the `ids` array among the passed
    // ones) instead of "b" (last in document order).
    act(() => callbacks[0]([entry("a", -2, false), entry("b", -25, false)]));

    expect(screen.getByTestId("active")).toHaveTextContent("b");
  });

  it("resolves correctly when several headings change state within a single batch (e.g. an anchor-link jump)", () => {
    document.body.innerHTML = '<h2 id="a"></h2><h2 id="b"></h2><h2 id="c"></h2>';
    render(<Probe ids={["a", "b", "c"]} />);

    // An anchor-link jump lands the reader inside "c"'s section: "a" and "b"
    // are reported passed and "c" intersecting, all in one callback batch,
    // with entries in an order that doesn't match the document.
    act(() =>
      callbacks[0]([entry("c", 40, true), entry("a", -300, false), entry("b", -150, false)]),
    );

    expect(screen.getByTestId("active")).toHaveTextContent("c");
  });

  it("falls back through multiple passed headings as the reader scrolls back up (C -> B -> A)", () => {
    document.body.innerHTML = '<h2 id="a"></h2><h2 id="b"></h2><h2 id="c"></h2>';
    render(<Probe ids={["a", "b", "c"]} />);

    // Scroll down: "a" passes, "b" enters the band.
    act(() => callbacks[0]([entry("a", -120, false), entry("b", 40, true)]));
    expect(screen.getByTestId("active")).toHaveTextContent("b");

    // Scroll down further: "b" passes, "c" enters the band.
    act(() => callbacks[0]([entry("b", -120, false), entry("c", 40, true)]));
    expect(screen.getByTestId("active")).toHaveTextContent("c");

    // Scroll back up: "c" leaves through the bottom (not reached again) —
    // falls back to "b", the most recently passed heading in document order.
    act(() => callbacks[0]([entry("c", 150, false)]));
    expect(screen.getByTestId("active")).toHaveTextContent("b");

    // Continue scrolling up: "b" also leaves through the bottom — falls back
    // to "a", now the only passed heading left.
    act(() => callbacks[0]([entry("b", 150, false)]));
    expect(screen.getByTestId("active")).toHaveTextContent("a");
  });
});
