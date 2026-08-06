import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../../test/render";
import FacebookIcon from "./FacebookIcon";
import MessengerIcon from "./MessengerIcon";

// Facebook/Messenger are drawn but deliberately unwired (owner call, 2026-08-06:
// "để đó trước, sau này dùng tới") — no screen renders them yet, so without a
// dedicated test they'd sit at 0% coverage and drag the repo-wide floor down.

describe("FacebookIcon", () => {
  it("renders an svg with the brand-blue f-mark, default size 18", () => {
    const { container } = renderWithProviders(<FacebookIcon />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute("width")).toBe("18");
    expect(svg?.getAttribute("height")).toBe("18");
    expect(svg?.querySelector('path[fill="#1877F2"]')).not.toBeNull();
  });

  it("accepts a custom size", () => {
    const { container } = renderWithProviders(<FacebookIcon size={32} />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("width")).toBe("32");
    expect(svg?.getAttribute("height")).toBe("32");
  });
});

describe("MessengerIcon", () => {
  it("renders an svg with the gradient bubble + bolt, default size 18", () => {
    const { container } = renderWithProviders(<MessengerIcon />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute("width")).toBe("18");
    expect(svg?.getAttribute("height")).toBe("18");
    const gradient = svg?.querySelector("linearGradient");
    expect(gradient).not.toBeNull();
    expect(gradient?.querySelectorAll("stop").length).toBe(3);
    expect(svg?.querySelector('path[fill="#FFFFFF"]')).not.toBeNull();
  });

  it("accepts a custom size", () => {
    const { container } = renderWithProviders(<MessengerIcon size={32} />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("width")).toBe("32");
    expect(svg?.getAttribute("height")).toBe("32");
  });
});
