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

  it("clears the active heading when it leaves the band alone, instead of staying stale", () => {
    document.body.innerHTML = '<h2 id="a"></h2><h2 id="b"></h2>';
    render(<Probe ids={["a", "b"]} />);

    // "a" becomes active.
    act(() => callbacks[0]([entry("a", 40, true)]));
    expect(screen.getByTestId("active")).toHaveTextContent("a");

    // "a" leaves the band alone — no other heading is delivered in this
    // batch, so a naive "last batch only" reducer would never call
    // setActiveId and activeId would stay stuck on "a" even though it's no
    // longer on screen. Since no heading is known to be intersecting, the
    // hook clears rather than keeping the stale value.
    act(() => callbacks[0]([entry("a", -120, false)]));

    expect(screen.getByTestId("active")).not.toHaveTextContent("a");
    expect(screen.getByTestId("active")).toHaveTextContent("");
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
});
