import { describe, expect, it, vi } from "vitest";
import { act, renderWithProviders, screen, userEvent } from "../../../test/render";
import HelpScrollTop from "./HelpScrollTop";

describe("<HelpScrollTop />", () => {
  it("stays hidden until the reader has scrolled past the first screen", () => {
    renderWithProviders(<HelpScrollTop />, { locale: "en" });
    expect(screen.queryByRole("button", { name: "Back to top" })).not.toBeInTheDocument();
  });

  it("appears after scrolling and returns to the top when pressed", async () => {
    window.scrollTo = vi.fn();
    renderWithProviders(<HelpScrollTop />, { locale: "en" });

    act(() => {
      Object.defineProperty(window, "scrollY", { value: 900, writable: true });
      window.dispatchEvent(new Event("scroll"));
    });

    await userEvent.click(screen.getByRole("button", { name: "Back to top" }));

    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });
});
