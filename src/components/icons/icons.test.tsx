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
import ClockIcon from "./ClockIcon";
import HeartIcon from "./HeartIcon";
import UsersIcon from "./UsersIcon";
import LockIcon from "./LockIcon";
import GlobeIcon from "./GlobeIcon";
import AlertIcon from "./AlertIcon";
import FileIcon from "./FileIcon";
import UploadIcon from "./UploadIcon";
import HourglassIcon from "./HourglassIcon";
import TargetIcon from "./TargetIcon";
import FlameIcon from "./FlameIcon";
import MedalIcon from "./MedalIcon";
import CrownIcon from "./CrownIcon";
import StackIcon from "./StackIcon";
import SproutIcon from "./SproutIcon";
import PencilIcon from "./PencilIcon";
import SparkleIcon from "./SparkleIcon";
import SearchIcon from "./SearchIcon";
import EyeIcon from "./EyeIcon";
import TrashIcon from "./TrashIcon";
import GearIcon from "./GearIcon";
import ExternalLinkIcon from "./ExternalLinkIcon";
import ChartBarIcon from "./ChartBarIcon";
import GripIcon from "./GripIcon";
import PlusIcon from "./PlusIcon";
import FolderIcon from "./FolderIcon";
import PublishIcon from "./PublishIcon";
import RestoreIcon from "./RestoreIcon";
import TextIcon from "./TextIcon";
import ImageIcon from "./ImageIcon";
import ClipboardCheckIcon from "./ClipboardCheckIcon";
import RadioDotIcon from "./RadioDotIcon";
import CheckSquareIcon from "./CheckSquareIcon";
import TrueFalseIcon from "./TrueFalseIcon";
import BlankIcon from "./BlankIcon";
import MatchIcon from "./MatchIcon";
import PieIcon from "./PieIcon";
import CalculatorIcon from "./CalculatorIcon";
import VideoIcon from "./VideoIcon";
import DownloadIcon from "./DownloadIcon";
import PaletteIcon from "./PaletteIcon";
import MegaphoneIcon from "./MegaphoneIcon";
import UserPlusIcon from "./UserPlusIcon";
import UserMinusIcon from "./UserMinusIcon";
import PaperclipIcon from "./PaperclipIcon";
import GraduationCapIcon from "./GraduationCapIcon";
import MenuIcon from "./MenuIcon";
import InfoIcon from "./InfoIcon";
import LightbulbIcon from "./LightbulbIcon";
import KeyIcon from "./KeyIcon";
import CircleIcon from "./CircleIcon";
import CalendarIcon from "./CalendarIcon";
import MaximizeIcon from "./MaximizeIcon";
import MinimizeIcon from "./MinimizeIcon";
import SendIcon from "./SendIcon";
import QuoteIcon from "./QuoteIcon";
import StickyNoteIcon from "./StickyNoteIcon";
import GradeIcon from "./GradeIcon";
import BoldIcon from "./BoldIcon";
import ItalicIcon from "./ItalicIcon";
import BulletListIcon from "./BulletListIcon";
import NumberedListIcon from "./NumberedListIcon";
import MoreVertIcon from "./MoreVertIcon";
import MonitorIcon from "./MonitorIcon";
import CreditCardIcon from "./CreditCardIcon";
import LogOutIcon from "./LogOutIcon";
import BanIcon from "./BanIcon";
import TagIcon from "./TagIcon";
import HomeIcon from "./HomeIcon";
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

const BATCH_B: Array<[string, IconComp, string]> = [
  ["clock", ClockIcon, "M12 8v4.2l2.8 1.8"],
  ["heart", HeartIcon, "M12 20s-7-4.4-9.3-8.6C1 8 2.8 4.5 6.2 4.5"],
  ["users", UsersIcon, "M3.5 19a5.5 5.5 0 0 1 11 0"],
  ["lock", LockIcon, "M8 10.5V7a4 4 0 0 1 8 0v3.5"],
  ["globe", GlobeIcon, "M3.5 12h17M12 3.5c2.5 2.3 2.5 14.7 0 17"],
  ["alert", AlertIcon, "M12 4 2.5 20h19L12 4Z"],
  ["file", FileIcon, "M13 3v6h6"],
  ["upload", UploadIcon, "M12 15V4M8 8l4-4 4 4"],
  ["hourglass", HourglassIcon, "M7 3c0 5 5 6 5 9M17 3c0 5-5 6-5 9"],
  ["target", TargetIcon, 'cx="12" cy="12" r="4.5"'],
];

describe("icon batch B", () => {
  it.each(BATCH_B)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });
});

const BATCH_C: Array<[string, IconComp, string]> = [
  ["flame", FlameIcon, "M12 3c1 3 4 4.5 4 8a4 4 0 0 1-8 0"],
  ["medal", MedalIcon, "m8.5 9.5-3-6M15.5 9.5l3-6"],
  ["crown", CrownIcon, "M4 18h16M4 18 3 8l5 4 4-7 4 7 5-4-1 10"],
  ["stack", StackIcon, "M12 3.5 21 8l-9 4.5L3 8l9-4.5Z"],
  ["sprout", SproutIcon, "M12 13c0-3 2.5-5 6-5 0 3-2.5 5-6 5Z"],
  ["pencil", PencilIcon, "M15.5 5.5 18.5 8.5M4 20l1-4L16 5a2 2 0 0 1 3 3L8 19l-4 1Z"],
  ["sparkle", SparkleIcon, "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17"],
];

describe("icon batch C", () => {
  it.each(BATCH_C)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("covers all 27 icons across the three batches", () => {
    expect(BATCH_A.length + BATCH_B.length + BATCH_C.length).toBe(27);
  });

  it("FlameIcon runs the flicker animation when motion is allowed", () => {
    // matchMedia is undefined here → useReducedMotion returns false → animation on.
    const { container } = renderWithProviders(<FlameIcon animate="flicker" />);
    expect(container.querySelector("svg")).toHaveAttribute("data-animate", "flicker");
  });
});

const BATCH_D: Array<[string, IconComp, string]> = [
  ["search", SearchIcon, "m21 21-4-4"],
  ["eye", EyeIcon, "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"],
  ["trash", TrashIcon, "M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"],
  ["gear", GearIcon, "M19 12a7 7 0 0 0-.1-1.2"],
  ["external-link", ExternalLinkIcon, "M14 4h6v6"],
  ["chart-bar", ChartBarIcon, "M8 19v-6M12 19V8M16 19v-9"],
  ["grip", GripIcon, 'cx="9" cy="6"'],
  ["plus", PlusIcon, "M12 5v14M5 12h14"],
  [
    "folder",
    FolderIcon,
    "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z",
  ],
  ["publish", PublishIcon, "M12 3v12M8 7l4-4 4 4"],
  ["restore", RestoreIcon, "M4 12a8 8 0 1 1 2.3 5.6"],
];

describe("icon batch D (course authoring)", () => {
  it.each(BATCH_D)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 38 across four batches", () => {
    expect(BATCH_A.length + BATCH_B.length + BATCH_C.length + BATCH_D.length).toBe(38);
  });
});

const BATCH_E: Array<[string, IconComp, string]> = [
  ["text", TextIcon, "M4 6h16M4 12h16M4 18h10"],
  ["image", ImageIcon, "m4 18 5-5 3 3 3-2 5 4"],
  ["clipboard-check", ClipboardCheckIcon, "m9 14 2 2 4-4"],
];

describe("icon batch E (lesson-editor stats)", () => {
  it.each(BATCH_E)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 41 across five batches", () => {
    expect(BATCH_A.length + BATCH_B.length + BATCH_C.length + BATCH_D.length + BATCH_E.length).toBe(
      41,
    );
  });
});

const BATCH_F: Array<[string, IconComp, string]> = [
  ["radio-dot", RadioDotIcon, 'cx="12" cy="12" r="8.5"'],
  ["check-square", CheckSquareIcon, "m8 12 2.5 2.5 4.5-5"],
  ["true-false", TrueFalseIcon, 'x="3" y="8" width="18" height="8"'],
  ["blank", BlankIcon, "M3 16h4M10 16h4M17 16h3"],
  ["match", MatchIcon, "M6 9h11l-3-3"],
  ["pie", PieIcon, "M12 12V3.5M12 12l7.5 4"],
  ["calculator", CalculatorIcon, 'x="5" y="3" width="14" height="18"'],
  ["video", VideoIcon, "m15 10 6-3v10l-6-3"],
];

describe("icon batch F (quiz builder)", () => {
  it.each(BATCH_F)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 49 across six batches", () => {
    expect(
      BATCH_A.length +
        BATCH_B.length +
        BATCH_C.length +
        BATCH_D.length +
        BATCH_E.length +
        BATCH_F.length,
    ).toBe(49);
  });

  it("CheckSquareIcon marks a [data-draw] stroke for self-draw", () => {
    expect(
      renderWithProviders(<CheckSquareIcon />).container.querySelector("[data-draw]"),
    ).not.toBeNull();
  });
});

const BATCH_G: Array<[string, IconComp, string]> = [
  ["download", DownloadIcon, "M12 15V3M8 11l4 4 4-4"],
  ["palette", PaletteIcon, "M12 3a9 9 0 0 0 0 18"],
  ["megaphone", MegaphoneIcon, "M20 9.5a3.5 3.5 0 0 1 0 5"],
  ["user-plus", UserPlusIcon, "M18 8.5v6M15 11.5h6"],
  ["user-minus", UserMinusIcon, "M15 11.5h6"],
  ["paperclip", PaperclipIcon, "M20 11.5 11.5 20a5 5 0 0 1-7-7"],
];

describe("icon batch G (gradebook + studio mop-up)", () => {
  it.each(BATCH_G)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 55 across seven batches", () => {
    expect(
      BATCH_A.length +
        BATCH_B.length +
        BATCH_C.length +
        BATCH_D.length +
        BATCH_E.length +
        BATCH_F.length +
        BATCH_G.length,
    ).toBe(55);
  });
});

const BATCH_H: Array<[string, IconComp, string]> = [
  ["graduation-cap", GraduationCapIcon, "M12 3.5 22 7.5 12 11.5 2 7.5 12 3.5Z"],
];

describe("icon batch H (student discovery + overview)", () => {
  it.each(BATCH_H)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 56 across eight batches", () => {
    expect(
      BATCH_A.length +
        BATCH_B.length +
        BATCH_C.length +
        BATCH_D.length +
        BATCH_E.length +
        BATCH_F.length +
        BATCH_G.length +
        BATCH_H.length,
    ).toBe(56);
  });
});

const BATCH_I: Array<[string, IconComp, string]> = [
  ["menu", MenuIcon, "M4 7h16M4 12h16M4 17h16"],
  ["info", InfoIcon, "M12 11v5"],
  [
    "lightbulb",
    LightbulbIcon,
    "M12 3a6 6 0 0 1 4 10.5c-.7.6-1 1.2-1 2H9c0-.8-.3-1.4-1-2A6 6 0 0 1 12 3Z",
  ],
  ["key", KeyIcon, "m11 11 9 9M18 18l2-2M15 15l2-2"],
  ["circle", CircleIcon, 'cx="12" cy="12" r="9"'],
  ["calendar", CalendarIcon, "M4 9h16M9 3v4M15 3v4"],
  ["maximize", MaximizeIcon, "M9 4H4v5M20 9V4h-5M4 15v5h5M15 20h5v-5"],
  ["minimize", MinimizeIcon, "M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5"],
];

describe("icon batch I (student player)", () => {
  it.each(BATCH_I)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 64 across nine batches", () => {
    expect(
      BATCH_A.length +
        BATCH_B.length +
        BATCH_C.length +
        BATCH_D.length +
        BATCH_E.length +
        BATCH_F.length +
        BATCH_G.length +
        BATCH_H.length +
        BATCH_I.length,
    ).toBe(64);
  });
});

const BATCH_J: Array<[string, IconComp, string]> = [
  ["send", SendIcon, "M21 4 3 11l7 3 3 7 8-17Z"],
  ["quote", QuoteIcon, "M9 8H6a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h2v1a2 2 0 0 1-2 2"],
  ["sticky-note", StickyNoteIcon, "M5 4h14v9l-6 6H5Z"],
  ["grade", GradeIcon, "M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9"],
  ["bold", BoldIcon, "M7 5v14M7 5h6a3.5 3.5 0 0 1 0 7H7"],
  ["italic", ItalicIcon, "M10 5h8M6 19h8M14 5l-4 14"],
  ["bullet-list", BulletListIcon, "M9 6h11M9 12h11M9 18h11"],
  ["numbered-list", NumberedListIcon, "M10 6h10M10 12h10M10 18h10"],
];

describe("icon batch J (student learning activities)", () => {
  it.each(BATCH_J)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 72 across ten batches", () => {
    expect(
      BATCH_A.length +
        BATCH_B.length +
        BATCH_C.length +
        BATCH_D.length +
        BATCH_E.length +
        BATCH_F.length +
        BATCH_G.length +
        BATCH_H.length +
        BATCH_I.length +
        BATCH_J.length,
    ).toBe(72);
  });
});

const BATCH_K: Array<[string, IconComp, string]> = [["more-vert", MoreVertIcon, 'cx="12" cy="5"']];

describe("icon batch K (student my-learning + momentum)", () => {
  it.each(BATCH_K)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 73 across eleven batches", () => {
    expect(
      BATCH_A.length +
        BATCH_B.length +
        BATCH_C.length +
        BATCH_D.length +
        BATCH_E.length +
        BATCH_F.length +
        BATCH_G.length +
        BATCH_H.length +
        BATCH_I.length +
        BATCH_J.length +
        BATCH_K.length,
    ).toBe(73);
  });
});

const BATCH_L: Array<[string, IconComp, string]> = [
  ["monitor", MonitorIcon, "M8 20h8M12 16v4"],
  ["credit-card", CreditCardIcon, "M3 10h18M7 15h4"],
  ["log-out", LogOutIcon, "m16 17 5-5-5-5M21 12H9"],
];

describe("icon batch L (account)", () => {
  it.each(BATCH_L)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 76 across twelve batches", () => {
    expect(
      BATCH_A.length +
        BATCH_B.length +
        BATCH_C.length +
        BATCH_D.length +
        BATCH_E.length +
        BATCH_F.length +
        BATCH_G.length +
        BATCH_H.length +
        BATCH_I.length +
        BATCH_J.length +
        BATCH_K.length +
        BATCH_L.length,
    ).toBe(76);
  });
});

const BATCH_M: Array<[string, IconComp, string]> = [
  ["ban", BanIcon, "m6.5 17.5 11-11"],
  ["tag", TagIcon, "M12.5 3.5H6a2 2 0 0 0-2 2v6.5"],
];

describe("icon batch M (admin)", () => {
  it.each(BATCH_M)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 78 across thirteen batches", () => {
    expect(
      BATCH_A.length +
        BATCH_B.length +
        BATCH_C.length +
        BATCH_D.length +
        BATCH_E.length +
        BATCH_F.length +
        BATCH_G.length +
        BATCH_H.length +
        BATCH_I.length +
        BATCH_J.length +
        BATCH_K.length +
        BATCH_L.length +
        BATCH_M.length,
    ).toBe(78);
  });
});

const BATCH_N: Array<[string, IconComp, string]> = [["home", HomeIcon, "M6 9.5V20h12V9.5"]];

describe("icon batch N (player navigation)", () => {
  it.each(BATCH_N)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 79 across fourteen batches", () => {
    expect(
      BATCH_A.length +
        BATCH_B.length +
        BATCH_C.length +
        BATCH_D.length +
        BATCH_E.length +
        BATCH_F.length +
        BATCH_G.length +
        BATCH_H.length +
        BATCH_I.length +
        BATCH_J.length +
        BATCH_K.length +
        BATCH_L.length +
        BATCH_M.length +
        BATCH_N.length,
    ).toBe(79);
  });
});
