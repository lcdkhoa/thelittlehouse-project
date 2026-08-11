import { act } from "react";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/render";
import HelpHTMLContent, { HELP_LOCALE_CHANGED } from "./HelpHTMLContent";

const BILINGUAL_CONTENT = `
  <section data-locale="vi">
    <h2 id="vi-heading">Tiêu đề tiếng Việt</h2>
    <p>Nội dung tiếng Việt</p>
  </section>
  <section data-locale="en">
    <h2 id="en-heading">English Heading</h2>
    <p>English content</p>
  </section>
`;

describe("HelpHTMLContent", () => {
  it("renders the HTML content via dangerouslySetInnerHTML", () => {
    renderWithProviders(
      <HelpHTMLContent content="<h2 id='intro'>Introduction</h2><p>Hello world</p>" />,
    );

    expect(screen.getByRole("heading", { name: "Introduction" })).toBeInTheDocument();
    expect(screen.getByText("Hello world")).toBeInTheDocument();
  });

  it("wraps content in a div with class help-prose", () => {
    const { container } = renderWithProviders(<HelpHTMLContent content="<p>Test</p>" />);

    expect(container.firstChild).toHaveClass("help-prose");
  });

  it("renders empty string without throwing", () => {
    const { container } = renderWithProviders(<HelpHTMLContent content="" />);

    expect(container.firstChild).toBeInTheDocument();
  });

  it("hides the non-active locale section on mount (en locale)", async () => {
    const { container } = renderWithProviders(
      <HelpHTMLContent content={BILINGUAL_CONTENT} />,
      { locale: "en" },
    );

    await act(async () => {});

    const viSection = container.querySelector('[data-locale="vi"]') as HTMLElement;
    const enSection = container.querySelector('[data-locale="en"]') as HTMLElement;

    expect(viSection.style.display).toBe("none");
    expect(enSection.style.display).toBe("");
  });

  it("hides the non-active locale section on mount (vi locale)", async () => {
    const { container } = renderWithProviders(
      <HelpHTMLContent content={BILINGUAL_CONTENT} />,
      { locale: "vi" },
    );

    await act(async () => {});

    const viSection = container.querySelector('[data-locale="vi"]') as HTMLElement;
    const enSection = container.querySelector('[data-locale="en"]') as HTMLElement;

    expect(viSection.style.display).toBe("");
    expect(enSection.style.display).toBe("none");
  });

  it("dispatches HELP_LOCALE_CHANGED event after applying locale visibility", async () => {
    const listener = vi.fn();
    window.addEventListener(HELP_LOCALE_CHANGED, listener);

    renderWithProviders(<HelpHTMLContent content={BILINGUAL_CONTENT} />, { locale: "vi" });
    await act(async () => {});

    expect(listener).toHaveBeenCalled();
    window.removeEventListener(HELP_LOCALE_CHANGED, listener);
  });
});
