import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import HelpTocDrawer from "./HelpTocDrawer";

beforeAll(() => {
  class FakeIntersectionObserver {
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
  }
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});

afterEach(() => {
  document.querySelectorAll(".help-prose").forEach((el) => el.remove());
});

function renderArticle(html: string) {
  const article = document.createElement("div");
  article.className = "help-prose";
  article.innerHTML = html;
  document.body.appendChild(article);
}

describe("<HelpTocDrawer />", () => {
  it("shows the table of contents only after the trigger is pressed", async () => {
    renderArticle('<h2 id="a">First topic</h2>');
    renderWithProviders(<HelpTocDrawer />, { locale: "en" });

    expect(screen.queryByRole("button", { name: "First topic" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Contents" }));

    expect(screen.getByRole("button", { name: "First topic" })).toBeInTheDocument();
  });

  it("gives the drawer an accessible name", async () => {
    renderArticle('<h2 id="a">First topic</h2>');
    renderWithProviders(<HelpTocDrawer />, { locale: "en" });

    await userEvent.click(screen.getByRole("button", { name: "Contents" }));

    expect(screen.getByRole("dialog", { name: "On this page" })).toBeInTheDocument();
  });
});
