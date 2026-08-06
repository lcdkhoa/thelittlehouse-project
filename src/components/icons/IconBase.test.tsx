import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import IconBase from "./IconBase";

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  );
}

describe("<IconBase />", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("renders an svg with the shared line-icon attributes", () => {
    const { container } = renderWithProviders(
      <IconBase>
        <path data-testid="child" d="M0 0h1" />
      </IconBase>,
    );
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute("viewBox", "0 0 24 24");
    expect(svg).toHaveAttribute("width", "24");
    expect(svg).toHaveAttribute("height", "24");
    expect(container.querySelector('[data-testid="child"]')).not.toBeNull();
  });

  it("is decorative (aria-hidden) with no title", () => {
    const { container } = renderWithProviders(
      <IconBase>
        <path d="M0 0" />
      </IconBase>,
    );
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("is an accessible image when given a title", () => {
    const { container, getByText } = renderWithProviders(
      <IconBase title="Ngọn lửa">
        <path d="M0 0" />
      </IconBase>,
    );
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("role", "img");
    expect(svg).not.toHaveAttribute("aria-hidden");
    expect(getByText("Ngọn lửa").tagName.toLowerCase()).toBe("title");
  });

  it("applies the size prop to width and height", () => {
    const { container } = renderWithProviders(
      <IconBase size={40}>
        <path d="M0 0" />
      </IconBase>,
    );
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("width", "40");
    expect(svg).toHaveAttribute("height", "40");
  });

  it("forwards data-testid to the root svg", () => {
    const { container } = renderWithProviders(
      <IconBase data-testid="my-icon">
        <path d="M0 0h1" />
      </IconBase>,
    );
    expect(container.querySelector('[data-testid="my-icon"]')?.tagName.toLowerCase()).toBe("svg");
  });

  it("reflects the animation via data-animate when motion is allowed", () => {
    stubMatchMedia(false);
    const { container } = renderWithProviders(
      <IconBase animate="flicker">
        <path d="M0 0" />
      </IconBase>,
    );
    expect(container.querySelector("svg")).toHaveAttribute("data-animate", "flicker");
  });

  it("suppresses animation under prefers-reduced-motion", () => {
    stubMatchMedia(true);
    const { container } = renderWithProviders(
      <IconBase animate="flicker">
        <path d="M0 0" />
      </IconBase>,
    );
    expect(container.querySelector("svg")).not.toHaveAttribute("data-animate");
  });
});
