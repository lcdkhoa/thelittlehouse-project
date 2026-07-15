import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import ClassificationField from "./ClassificationField";
import { encodeClassificationPlacement } from "@/lib/classification-question";

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key}:${JSON.stringify(values)}` : key;

const categories = [
  { id: "cat1", label: "Mammals" },
  { id: "cat2", label: "Birds" },
];
const cards = [
  { id: "card1", text: "Dog" },
  { id: "card2", text: "Eagle" },
];

function baseProps(overrides: Partial<Parameters<typeof ClassificationField>[0]> = {}) {
  return {
    categories,
    cards,
    value: [] as string[],
    disabled: false,
    onChange: vi.fn(),
    t,
    ...overrides,
  };
}

describe("ClassificationField", () => {
  it("renders the unsorted tray and category baskets", () => {
    renderWithProviders(<ClassificationField {...baseProps()} />);
    expect(screen.getByText("Dog")).toBeInTheDocument();
    expect(screen.getByText("Eagle")).toBeInTheDocument();
    expect(screen.getByText("Mammals")).toBeInTheDocument();
    expect(screen.getByText("Birds")).toBeInTheDocument();
  });

  it("tap-to-place: selecting a card then tapping a basket places it there", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<ClassificationField {...baseProps({ onChange })} />);

    await user.click(screen.getByText("Dog"));
    await user.click(screen.getByText("Mammals"));

    expect(onChange).toHaveBeenCalledWith([encodeClassificationPlacement("card1", "cat1")]);
  });

  it("tapping the tray while a placed card is selected removes its placement", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const value = [encodeClassificationPlacement("card1", "cat1")];
    renderWithProviders(<ClassificationField {...baseProps({ value, onChange })} />);

    // "Dog" now sits in the Mammals basket, not the tray. The tray's own click
    // handler is bound to its drop-zone box, not the "Unsorted" label above
    // it — click "Eagle" (still unplaced, so it's rendered inside that zone)
    // to hit the zone's click handler via bubbling.
    await user.click(screen.getByText("Dog"));
    await user.click(screen.getByText("Eagle"));

    expect(onChange).toHaveBeenCalledWith([]);
  });

  it("does not respond to taps when disabled", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<ClassificationField {...baseProps({ disabled: true, onChange })} />);

    await user.click(screen.getByText("Dog"));
    await user.click(screen.getByText("Mammals"));

    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows correct/wrong markers once graded via correctCards", () => {
    const value = [
      encodeClassificationPlacement("card1", "cat1"), // correct
      encodeClassificationPlacement("card2", "cat1"), // wrong (Eagle belongs to cat2)
    ];
    const correctCards = [
      { id: "card1", categoryId: "cat1" },
      { id: "card2", categoryId: "cat2" },
    ];
    renderWithProviders(
      <ClassificationField {...baseProps({ value, correctCards })} />,
    );
    // Both cards were placed in the "Mammals" basket (cat1) — card1 correctly,
    // card2 wrongly (its correct category is cat2) — so that basket's score is
    // 1/2 correct, not 1/1; the "Birds" basket has nothing placed and renders
    // no score at all. (Stub `t` renders an interpolated key as "key:{...}".)
    expect(
      screen.getByText(t("courses.quiz.classifyBasketScore", { correct: 1, total: 2 })),
    ).toBeInTheDocument();
  });

  it("does not allow further placement once graded (interactive=false)", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const value = [encodeClassificationPlacement("card1", "cat1")];
    const correctCards = [{ id: "card1", categoryId: "cat1" }];
    renderWithProviders(
      <ClassificationField {...baseProps({ value, correctCards, onChange })} />,
    );
    await user.click(screen.getByText("Eagle"));
    await user.click(screen.getByText("Mammals"));
    expect(onChange).not.toHaveBeenCalled();
  });
});
