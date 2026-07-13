import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import HelpTableOfContents from "./HelpTableOfContents";

beforeAll(() => {
  class FakeIntersectionObserver {
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
  }
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});

// `renderArticle` appends a plain DOM node outside React's tree (it stands in
// for the server-rendered MDX body `HelpTableOfContents` scans on mount), so
// RTL's automatic `cleanup()` never removes it — do that ourselves.
afterEach(() => {
  document.querySelectorAll(".help-prose").forEach((el) => el.remove());
});

function renderArticle(html: string) {
  const article = document.createElement("div");
  article.className = "help-prose";
  article.innerHTML = html;
  document.body.appendChild(article);
  return article;
}

describe("<HelpTableOfContents />", () => {
  it("renders nothing when the article has no headings", () => {
    renderArticle("<p>No headings here.</p>");
    const { container } = renderWithProviders(<HelpTableOfContents />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists each h2/h3 found in the article, in document order", () => {
    renderArticle('<h2 id="a">First topic</h2><h3 id="b">Sub topic</h3><h2 id="c">Second topic</h2>');
    renderWithProviders(<HelpTableOfContents />);

    const items = screen.getAllByRole("button");
    expect(items.map((el) => el.textContent)).toEqual(["First topic", "Sub topic", "Second topic"]);
  });

  it("scrolls to the matching heading when a TOC entry is clicked", async () => {
    const article = renderArticle('<h2 id="target">Target heading</h2>');
    const heading = article.querySelector("#target") as HTMLElement;
    heading.getBoundingClientRect = () => ({ top: 500 }) as DOMRect;
    window.scrollTo = vi.fn();

    renderWithProviders(<HelpTableOfContents />);
    await userEvent.click(screen.getByRole("button", { name: "Target heading" }));

    expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: "smooth" }));
  });
});
