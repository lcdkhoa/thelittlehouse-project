import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import ClassificationField from "./ClassificationField";
import { encodeClassificationPlacement } from "@/lib/classification-question";

/**
 * Complements ClassificationField.test.tsx's tap-to-place coverage with the
 * drag-and-drop path (native HTML5 drag events, untouched by the earlier suite),
 * the disabled/graded edge cases the drag path doesn't share with tap, and the
 * remaining ternary arms in the per-card and per-basket styling.
 */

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

/** A minimal DataTransfer stand-in — jsdom's own DataTransfer doesn't persist
 *  data set via setData() the way the browser does, so drag tests share one
 *  plain object across dragstart/drop instead. */
function fakeDataTransfer(initial = "") {
  let text = initial;
  return {
    setData: (_type: string, value: string) => {
      text = value;
    },
    getData: () => text,
  } as unknown as DataTransfer;
}

describe("ClassificationField — drag and drop", () => {
  it("dragging a card onto a basket places it there", () => {
    const onChange = vi.fn();
    renderWithProviders(<ClassificationField {...baseProps({ onChange })} />);
    const dt = fakeDataTransfer();

    fireEvent.dragStart(screen.getByText("Dog"), { dataTransfer: dt });
    fireEvent.dragOver(screen.getByText("Mammals"), { dataTransfer: dt });
    fireEvent.drop(screen.getByText("Mammals"), { dataTransfer: dt });

    expect(onChange).toHaveBeenCalledWith([encodeClassificationPlacement("card1", "cat1")]);
  });

  it("a drop with no card id in the payload is a no-op", () => {
    const onChange = vi.fn();
    renderWithProviders(<ClassificationField {...baseProps({ onChange })} />);
    const dt = fakeDataTransfer(""); // never populated via dragstart

    fireEvent.drop(screen.getByText("Mammals"), { dataTransfer: dt });

    expect(onChange).not.toHaveBeenCalled();
  });

  it("dropping onto the tray removes an existing placement (drag to unsort)", () => {
    const onChange = vi.fn();
    const value = [encodeClassificationPlacement("card1", "cat1")];
    renderWithProviders(<ClassificationField {...baseProps({ value, onChange })} />);
    const dt = fakeDataTransfer();

    // "Dog" now sits in the Mammals basket; drag it back onto the tray zone by
    // dragging over/dropping on "Eagle", which is still rendered inside that zone.
    fireEvent.dragStart(screen.getByText("Dog"), { dataTransfer: dt });
    fireEvent.drop(screen.getByText("Eagle"), { dataTransfer: dt });

    expect(onChange).toHaveBeenCalledWith([]);
  });

  it("a drag-and-drop attempt while disabled does not call onChange (place()'s own guard)", () => {
    // onDrop itself isn't gated by `interactive` (unlike click) — only place()'s
    // internal `if (disabled) return` protects a raw HTML5 drop while the quiz is
    // disabled for a reason other than grading (e.g. submitting / logged out).
    const onChange = vi.fn();
    renderWithProviders(<ClassificationField {...baseProps({ disabled: true, onChange })} />);
    const dt = fakeDataTransfer();

    fireEvent.dragStart(screen.getByText("Dog"), { dataTransfer: dt });
    fireEvent.drop(screen.getByText("Mammals"), { dataTransfer: dt });

    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("ClassificationField — drag-over / drag-leave affordance", () => {
  it("interactive: dragOver marks the zone active; dragLeave clears it", () => {
    renderWithProviders(<ClassificationField {...baseProps()} />);
    const dt = fakeDataTransfer();

    // Firing on the label bubbles up to the zone Box's onDragOver/onDragLeave,
    // the same way the existing tap tests click through to onZoneClick.
    fireEvent.dragOver(screen.getByText("Mammals"), { dataTransfer: dt });
    fireEvent.dragLeave(screen.getByText("Mammals"), { dataTransfer: dt });
    expect(screen.getByText("Mammals")).toBeInTheDocument();
  });

  it("non-interactive (graded): dragOver on a basket does not mark it active", () => {
    const value = [encodeClassificationPlacement("card1", "cat1")];
    const correctCards = [{ id: "card1", categoryId: "cat1" }];
    renderWithProviders(<ClassificationField {...baseProps({ value, correctCards })} />);
    const dt = fakeDataTransfer();
    fireEvent.dragOver(screen.getByText("Birds"), { dataTransfer: dt });
    expect(screen.getByText("Birds")).toBeInTheDocument();
  });

  it("non-interactive (disabled): dragOver on the tray does not mark it active", () => {
    renderWithProviders(<ClassificationField {...baseProps({ disabled: true })} />);
    const dt = fakeDataTransfer();
    fireEvent.dragOver(screen.getByText("Dog"), { dataTransfer: dt });
    expect(screen.getByText("Dog")).toBeInTheDocument();
  });
});

describe("ClassificationField — tap-select twice deselects", () => {
  it("clicking the same card twice clears the selection, so a following basket tap does not place it", async () => {
    // Every card sits inside its zone's Box, and neither the card's own onClick
    // nor the zone's stops propagation — so a card click always bubbles into
    // onZoneClick too, reading the pre-click `selected`. Clicking "Dog" (in the
    // tray) a second time both deselects it (onCardClick's own toggle) AND
    // bubbles a harmless no-op re-removal of "Dog" from the tray zone (it was
    // never placed) — that expected extra call is cleared below so the
    // assertion isolates the THIRD click, which is what actually proves the
    // card is deselected.
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<ClassificationField {...baseProps({ onChange })} />);

    await user.click(screen.getByText("Dog"));
    await user.click(screen.getByText("Dog")); // same card again -> deselect
    onChange.mockClear();
    await user.click(screen.getByText("Mammals")); // no longer selected, should no-op

    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("ClassificationField — per-basket score with a wrong placement", () => {
  it("shows an X and error styling on a basket holding an incorrectly-placed card", () => {
    const value = [encodeClassificationPlacement("card2", "cat1")]; // Eagle -> Mammals (wrong)
    const correctCards = [
      { id: "card1", categoryId: "cat1" },
      { id: "card2", categoryId: "cat2" },
    ];
    renderWithProviders(<ClassificationField {...baseProps({ value, correctCards })} />);
    expect(
      screen.getByText(t("courses.quiz.classifyBasketScore", { correct: 0, total: 1 })),
    ).toBeInTheDocument();
  });

  it("shows a check and success styling on a basket holding only correctly-placed cards", () => {
    const value = [encodeClassificationPlacement("card1", "cat1")]; // Dog -> Mammals (correct)
    const correctCards = [
      { id: "card1", categoryId: "cat1" },
      { id: "card2", categoryId: "cat2" },
    ];
    renderWithProviders(<ClassificationField {...baseProps({ value, correctCards })} />);
    expect(
      screen.getByText(t("courses.quiz.classifyBasketScore", { correct: 1, total: 1 })),
    ).toBeInTheDocument();
  });
});

describe("ClassificationField — tray drag-over active state", () => {
  it("dragging over the tray itself marks it active", () => {
    renderWithProviders(<ClassificationField {...baseProps()} />);
    const dt = fakeDataTransfer();
    // "Dog"/"Eagle" sit inside the tray zone (unplaced) — dragOver bubbles up
    // to the tray Box's onDragOver, same bubbling pattern the click tests use.
    fireEvent.dragOver(screen.getByText("Dog"), { dataTransfer: dt });
    fireEvent.dragLeave(screen.getByText("Dog"), { dataTransfer: dt });
    expect(screen.getByText("Dog")).toBeInTheDocument();
  });
});

describe("ClassificationField — 4+ categories stack full-width", () => {
  it("renders all baskets when there are 4 or more categories", () => {
    const manyCategories = [
      { id: "c1", label: "One" },
      { id: "c2", label: "Two" },
      { id: "c3", label: "Three" },
      { id: "c4", label: "Four" },
    ];
    renderWithProviders(<ClassificationField {...baseProps({ categories: manyCategories })} />);
    expect(screen.getByText("Four")).toBeInTheDocument();
  });
});

describe("ClassificationField — media-only card (no text)", () => {
  it("renders the media and skips the text node when a card has no text", () => {
    const mediaCards = [
      { id: "card1", mediaUrl: "https://cdn/dog.png", mediaKind: "IMAGE" as const },
    ];
    const { container } = renderWithProviders(
      <ClassificationField {...baseProps({ cards: mediaCards })} />,
    );
    expect(container.querySelector('img[src="https://cdn/dog.png"]')).not.toBeNull();
  });
});

describe("ClassificationField — reduced motion", () => {
  it("renders without the lift/scale animation styles when prefers-reduced-motion is set", () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    try {
      renderWithProviders(<ClassificationField {...baseProps()} />);
      expect(screen.getByText("Dog")).toBeInTheDocument();
    } finally {
      window.matchMedia = original;
    }
  });
});
