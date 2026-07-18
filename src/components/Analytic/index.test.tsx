import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import Analytic from "./index";

const initGA = vi.fn();
const logPageView = vi.fn();
vi.mock("./utils", () => ({
  initGA: () => initGA(),
  logPageView: () => logPageView(),
}));

let path = "/a";
vi.mock("next/navigation", () => ({
  usePathname: () => path,
  useSearchParams: () => new URLSearchParams(),
}));

describe("Analytic", () => {
  beforeEach(() => {
    initGA.mockClear();
    logPageView.mockClear();
    path = "/a";
  });

  it("initialises GA and logs a page view on mount", () => {
    render(<Analytic />);
    expect(initGA).toHaveBeenCalled();
    expect(logPageView).toHaveBeenCalled();
  });

  it("logs a new page view when the path changes", () => {
    const { rerender } = render(<Analytic />);
    logPageView.mockClear();
    path = "/b";
    rerender(<Analytic />);
    expect(logPageView).toHaveBeenCalled();
  });

  it("renders nothing", () => {
    const { container } = render(<Analytic />);
    expect(container).toBeEmptyDOMElement();
  });
});
