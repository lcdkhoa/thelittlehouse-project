import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/render";
import BookOpenIcon from "./BookOpenIcon";
import BookIcon from "./BookIcon";
import PlayIcon from "./PlayIcon";
import HelpIcon from "./HelpIcon";
import ChatIcon from "./ChatIcon";
import ChevronIcon from "./ChevronIcon";
import ArrowIcon from "./ArrowIcon";
import XIcon from "./XIcon";
import CheckIcon from "./CheckIcon";
import CheckCircleIcon from "./CheckCircleIcon";
import type { IconProps } from "./types";

type IconComp = (props: IconProps) => React.JSX.Element;

// [name, Component, a distinctive path/attr fragment copied from the mockup markup]
const BATCH_A: Array<[string, IconComp, string]> = [
  ["book-open", BookOpenIcon, "M12 6.5C10.5 5.5 8 5 4 5v13"],
  ["book", BookIcon, "M6 3h11a2 2 0 0 1 2 2v15"],
  ["play", PlayIcon, "M8 5.5v13l11-6.5-11-6.5Z"],
  ["help", HelpIcon, "M9.2 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4"],
  ["chat", ChatIcon, "M20 12a7.5 7.5 0 0 1-10.8 6.7L4 20l1.3-4A7.5 7.5 0 1 1 20 12Z"],
  ["chevron", ChevronIcon, "m6 9 6 6 6-6"],
  ["arrow", ArrowIcon, "M5 12h13M13 6l6 6-6 6"],
  ["x", XIcon, "m6 6 12 12M18 6 6 18"],
  ["check", CheckIcon, "m5 12.5 4.5 4.5L19 6.5"],
  ["check-circle", CheckCircleIcon, "m8.5 12 2.4 2.4L16 9"],
];

describe("icon batch A", () => {
  it.each(BATCH_A)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("PlayIcon exposes a [data-pulse] hook for parent-hover animation", () => {
    const { container } = renderWithProviders(<PlayIcon />);
    expect(container.querySelector("[data-pulse]")).not.toBeNull();
  });

  it("CheckIcon and CheckCircleIcon mark a [data-draw] stroke for self-draw", () => {
    const check = renderWithProviders(<CheckIcon />);
    expect(check.container.querySelector("[data-draw]")).not.toBeNull();
    const circle = renderWithProviders(<CheckCircleIcon />);
    expect(circle.container.querySelector("[data-draw]")).not.toBeNull();
  });
});
