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
});
