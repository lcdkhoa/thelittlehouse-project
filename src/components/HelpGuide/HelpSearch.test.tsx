import { describe, expect, it } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import HelpSearch from "./HelpSearch";
import type { HelpSearchEntry } from "@/lib/help-content";

const entries: HelpSearchEntry[] = [
  {
    locale: "en",
    slug: "quiz",
    sectionId: "question-bank",
    groupTitle: "Quizzes",
    sectionTitle: "Shared question bank",
    text: "Import questions from a Word file.",
  },
  {
    locale: "en",
    slug: "certificates",
    sectionId: "issue",
    groupTitle: "Certificates",
    sectionTitle: "Issue a certificate",
    text: "Students get a certificate when they finish the course.",
  },
];

describe("<HelpSearch />", () => {
  it("shows no listbox until the query is long enough", async () => {
    renderWithProviders(<HelpSearch entries={entries} />);
    await userEvent.type(screen.getByRole("combobox"), "q");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("links each result at the section anchor", async () => {
    renderWithProviders(<HelpSearch entries={entries} />);
    await userEvent.type(screen.getByRole("combobox"), "question bank");

    expect(screen.getByRole("option", { name: /Shared question bank/ })).toHaveAttribute(
      "href",
      "/help/quiz#question-bank",
    );
  });

  it("moves the active option with the arrow keys", async () => {
    renderWithProviders(<HelpSearch entries={entries} />);
    const input = screen.getByRole("combobox");
    await userEvent.type(input, "certificate");
    await userEvent.type(input, "{ArrowDown}");

    expect(screen.getAllByRole("option")[0]).toHaveAttribute("aria-selected", "true");
  });

  it("reports an empty state when nothing matches", async () => {
    renderWithProviders(<HelpSearch entries={entries} />);
    await userEvent.type(screen.getByRole("combobox"), "zzzz");

    expect(screen.getByText("No matching section.")).toBeInTheDocument();
  });

  it("keeps aria-controls resolvable even when there are no results", async () => {
    renderWithProviders(<HelpSearch entries={entries} />);
    const input = screen.getByRole("combobox");
    await userEvent.type(input, "zzzz");

    const controlsId = input.getAttribute("aria-controls");
    expect(controlsId).toBeTruthy();
    expect(document.getElementById(controlsId as string)).toBeInTheDocument();
  });

  it("clears the query on Escape", async () => {
    renderWithProviders(<HelpSearch entries={entries} />);
    const input = screen.getByRole("combobox");
    await userEvent.type(input, "question");
    await userEvent.type(input, "{Escape}");

    expect(input).toHaveValue("");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});
