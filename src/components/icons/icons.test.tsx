import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/render";
import ActivityIcon from "./ActivityIcon";
import BookOpenIcon from "./BookOpenIcon";
import AtomIcon from "./AtomIcon";
import BriefcaseIcon from "./BriefcaseIcon";
import DumbbellIcon from "./DumbbellIcon";
import FlaskIcon from "./FlaskIcon";
import LanguageIcon from "./LanguageIcon";
import MusicIcon from "./MusicIcon";
import ScalesIcon from "./ScalesIcon";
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
import CopyIcon from "./CopyIcon";
import UndoIcon from "./UndoIcon";
import RedoIcon from "./RedoIcon";
import AlignLeftIcon from "./AlignLeftIcon";
import AlignCenterIcon from "./AlignCenterIcon";
import AlignRightIcon from "./AlignRightIcon";
import DividerIcon from "./DividerIcon";
import StrikethroughIcon from "./StrikethroughIcon";
import SubscriptIcon from "./SubscriptIcon";
import SuperscriptIcon from "./SuperscriptIcon";
import TableIcon from "./TableIcon";
import CodeIcon from "./CodeIcon";
import BracesIcon from "./BracesIcon";
import ColorResetIcon from "./ColorResetIcon";
import AspectRatioIcon from "./AspectRatioIcon";
import FlipIcon from "./FlipIcon";
import RotateLeftIcon from "./RotateLeftIcon";
import RotateRightIcon from "./RotateRightIcon";
import SwapHorizontalIcon from "./SwapHorizontalIcon";
import MinusIcon from "./MinusIcon";
import BellIcon from "./BellIcon";
import MarkAllReadIcon from "./MarkAllReadIcon";
import LogInIcon from "./LogInIcon";
import UserCircleIcon from "./UserCircleIcon";
import ChalkboardIcon from "./ChalkboardIcon";
import AlertCircleIcon from "./AlertCircleIcon";
import CancelCircleIcon from "./CancelCircleIcon";
import VerifiedBadgeIcon from "./VerifiedBadgeIcon";
import EyeOffIcon from "./EyeOffIcon";
import ChevronDoubleIcon from "./ChevronDoubleIcon";
import TrendingUpIcon from "./TrendingUpIcon";
import TrophyIcon from "./TrophyIcon";
import ListCheckIcon from "./ListCheckIcon";
import GamepadIcon from "./GamepadIcon";
import type { IconProps } from "./types";

type IconComp = (props: IconProps) => React.JSX.Element;

// [name, Component, a distinctive path/attr fragment copied from the mockup markup]
const BATCH_A: Array<[string, IconComp, string]> = [
  ["book-open", BookOpenIcon, "M12 6.75C10.3 5.6 7.7"],
  ["book", BookIcon, "M6 3.5h13a1 1 0 0 1"],
  ["play", PlayIcon, "M8 6.35a1.2 1.2 0 0"],
  ["help", HelpIcon, "M9.4 9.6a3 3 0 0 1"],
  ["chat", ChatIcon, "M20.5 11.75a8.5 8.5"],
  ["chevron", ChevronIcon, "m6 9 6 6 6-6"],
  ["arrow", ArrowIcon, "M5 12h14M13.5 6.5 19"],
  ["x", XIcon, "M5.5 5.5 18.5 18.5M18.5"],
  ["check", CheckIcon, "M4.5 12.5 9 17 19 6.5"],
  ["check-circle", CheckCircleIcon, "M7.5 12.5 10.5 15 16.5"],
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

  it("carries pathLength=24 through to the DOM so the self-draw dash maths is exact", () => {
    // IconBase hard-codes strokeDasharray:24 in user units, so a [data-draw] path
    // only animates correctly if its own length is normalised onto that scale.
    // Asserting on the rendered element (not the source) proves React actually
    // emits the attribute — without it, HeadphonesIcon's 29-unit headband ends the
    // animation with a permanent ~5-unit gap.
    const { container } = renderWithProviders(<CheckIcon />);
    expect(container.querySelector("[data-draw]")?.getAttribute("pathLength")).toBe("24");
  });
});

const BATCH_B: Array<[string, IconComp, string]> = [
  ["clock", ClockIcon, "M12 7.5V12l3.25 2"],
  ["heart", HeartIcon, "M12 19.6 4.9 12.5a5.05"],
  ["users", UsersIcon, "M3.5 19.5a6 6 0 0 1"],
  ["lock", LockIcon, "M8 10.5V7a4 4 0 0 1"],
  ["globe", GlobeIcon, "M3 12h18"],
  ["alert", AlertIcon, "M10.3 4.15 2.62 17.6A2"],
  ["file", FileIcon, "M13.5 3.5H7.5a2 2 0"],
  ["upload", UploadIcon, "M12 15.5V4M8 8l4-4"],
  ["hourglass", HourglassIcon, "M6.5 3.5h11M6.5 20.5h11"],
  ["target", TargetIcon, 'cx="12" cy="12" r="1.35"'],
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
  ["flame", FlameIcon, "M9.25 14.75A2.75 2.75"],
  ["medal", MedalIcon, "M8.5 3 11 8.75M15.5"],
  ["crown", CrownIcon, "M4 18.5h16"],
  ["stack", StackIcon, "M12 3.5 20.5 8 12 12.5"],
  ["sprout", SproutIcon, "M12 20.5v-6.5"],
  ["pencil", PencilIcon, "M15 5.5 18.5 9"],
  ["sparkle", SparkleIcon, "M12 3.5 13.94 10.06"],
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
  ["search", SearchIcon, "m15.25 15.25 4.75 4.75"],
  ["eye", EyeIcon, "M2.75 12C5.5 8 8.5"],
  ["trash", TrashIcon, "M4 7h16"],
  ["gear", GearIcon, "M10.61 3.21A8.9 8.9"],
  ["external-link", ExternalLinkIcon, "M14 4.5h5.5V10"],
  ["chart-bar", ChartBarIcon, "M4 4v14.5a1.5 1.5 0"],
  ["grip", GripIcon, 'cx="15" cy="18" r="1.2"'],
  ["plus", PlusIcon, "M12 5v14M5 12h14"],
  ["folder", FolderIcon, "M3.5 6.5A2 2 0 0 1"],
  ["publish", PublishIcon, "M12 2.5c2.75 2.6 4.25"],
  ["restore", RestoreIcon, "M21 17a9 9 0 0 0-15-6.7L3 13"],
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
  ["text", TextIcon, "M4 6h16M4 12h16M4 18h11"],
  ["image", ImageIcon, "M3.9 16.5 8 12.4a1.5"],
  ["clipboard-check", ClipboardCheckIcon, "M9 4.5H7A2.5 2.5 0"],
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
  ["radio-dot", RadioDotIcon, 'cx="12" cy="12" r="3.25"'],
  ["check-square", CheckSquareIcon, "M7.5 12.5 10.5 15 16.5"],
  ["true-false", TrueFalseIcon, "M3 8.75 6.25 12 12"],
  ["blank", BlankIcon, "M4 7.5h16M4 12h10"],
  ["match", MatchIcon, "M4.5 9h11m-3-3 3 3-3"],
  ["pie", PieIcon, "M20 16.1A9 9 0 1 1"],
  ["calculator", CalculatorIcon, 'cx="15" cy="17.25" r="1.05"'],
  ["video", VideoIcon, "M15.5 13.5 20.5 16.25V7.75L15.5"],
];

// Bộ icon theo môn học (D-362) — 7 glyph mới; các môn còn lại dùng lại glyph sẵn có.
const BATCH_T: Array<[string, IconComp, string]> = [
  ["atom", AtomIcon, 'ry="3.6"'],
  ["flask", FlaskIcon, "M9.5 3v5.5"],
  ["scales", ScalesIcon, "M5.5 8 2.5 14.5h6Z"],
  ["language", LanguageIcon, "M13.5 20 17 10.5 20.5 20"],
  ["music", MusicIcon, "M9.5 17.5V5l10-1.8v12"],
  ["dumbbell", DumbbellIcon, "M8 12h8"],
  ["briefcase", BriefcaseIcon, "M8.5 7.5V6a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v1.5"],
];

describe("icon batch T (subject pack)", () => {
  it.each(BATCH_T)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });
});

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
  ["download", DownloadIcon, "M12 4v11.5M8 11.5l4"],
  ["palette", PaletteIcon, "M12 3a9 9 0 1 0 0 18c1.35"],
  ["megaphone", MegaphoneIcon, "M4 10.75 19.5 6v12L4"],
  ["user-plus", UserPlusIcon, "M3 19.5a6.25 6.25 0"],
  ["user-minus", UserMinusIcon, "M3 19.5a6.25 6.25 0"],
  ["paperclip", PaperclipIcon, "M19.5 11.75 11 20.25a5.25"],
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
  ["graduation-cap", GraduationCapIcon, "M12 4 21 8l-9 4-9-4"],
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
  ["menu", MenuIcon, "M4 6h16M4 12h16M4 18h16"],
  ["info", InfoIcon, "M12 11.25v5"],
  ["lightbulb", LightbulbIcon, "M12 3.25a6.25 6.25"],
  ["key", KeyIcon, "m11.75 11.75 8 8"],
  ["circle", CircleIcon, 'cx="12" cy="12" r="9"'],
  ["calendar", CalendarIcon, "M3.5 10h17M8.5 3v4M15.5"],
  ["maximize", MaximizeIcon, "M9 3.5H5.5a2 2 0 0"],
  ["minimize", MinimizeIcon, "M3.5 9H7a2 2 0 0 0"],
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
  ["send", SendIcon, "M20.5 3.5 3.6 10.35a.75.75"],
  ["quote", QuoteIcon, "M4 15.5c0-3.5 1.6-6.1"],
  ["sticky-note", StickyNoteIcon, "M4.5 6.5A2 2 0 0 1"],
  ["grade", GradeIcon, "M12 3.65 14.32 9.15"],
  ["bold", BoldIcon, "M7 5.5h5.75a3.75 3.75"],
  ["italic", ItalicIcon, "M10 5.5h8.5M5.5 18.5H14M14.75"],
  ["bullet-list", BulletListIcon, "M9 6h11M9 12h11M9 18h11"],
  ["numbered-list", NumberedListIcon, "M10 6h10M10 12h10M10"],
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

const BATCH_K: Array<[string, IconComp, string]> = [
  ["more-vert", MoreVertIcon, 'cx="12" cy="18.5" r="1.35"'],
];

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
  ["monitor", MonitorIcon, "M12 17v3.5M8 20.5h8"],
  ["credit-card", CreditCardIcon, "M2.5 10h19"],
  ["log-out", LogOutIcon, "M9.5 21H6A2.5 2.5 0"],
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
  ["ban", BanIcon, "M7 17 17 7"],
  ["tag", TagIcon, "M12.5 3.5H6a2 2 0 0"],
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

const BATCH_N: Array<[string, IconComp, string]> = [["home", HomeIcon, "M3.5 10.75 10.85 4.6a1.8"]];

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

const BATCH_O: Array<[string, IconComp, string]> = [
  ["copy", CopyIcon, "M16 8V6a2 2 0 0 0-2-2"],
  ["undo", UndoIcon, "M9 14 4 9l5-5"],
  ["redo", RedoIcon, "m15 14 5-5-5-5"],
  ["align-left", AlignLeftIcon, "M4 6h16M4 12h10M4 18h13"],
  ["align-center", AlignCenterIcon, "M4 6h16M7 12h10M5.5 18h13"],
  ["align-right", AlignRightIcon, "M4 6h16M10 12h10M7 18h13"],
  ["divider", DividerIcon, "M4 12h16"],
  ["strikethrough", StrikethroughIcon, "M15.5 6.5H10a2.5 2.5 0 0 0 0 5"],
  ["subscript", SubscriptIcon, "M5 9 11 15M11 9 5 15"],
  ["superscript", SuperscriptIcon, "M14 4a1.2 1.2 0 0 1 2.06.825"],
  ["table", TableIcon, "M4 12h16M12 4v16"],
  ["code", CodeIcon, "M9 6.5 3.5 12 9 17.5"],
  ["braces", BracesIcon, "M8.5 5a2 2 0 0 0-2 2"],
  ["color-reset", ColorResetIcon, "M12 5.5 7.5 14a5 5 0 1 0 9 0Z"],
];

describe("icon batch O (editor text-formatting)", () => {
  it.each(BATCH_O)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 93 across fifteen batches", () => {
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
        BATCH_N.length +
        BATCH_O.length,
    ).toBe(93);
  });

  it("DividerIcon marks a [data-draw] stroke for self-draw", () => {
    expect(
      renderWithProviders(<DividerIcon />).container.querySelector("[data-draw]"),
    ).not.toBeNull();
  });
});

const BATCH_P: Array<[string, IconComp, string]> = [
  ["aspect-ratio", AspectRatioIcon, "M4 9V6a2 2 0 0 1 2-2h3"],
  ["flip", FlipIcon, "M12 4v16"],
  ["rotate-left", RotateLeftIcon, "M3 3v5h5"],
  ["rotate-right", RotateRightIcon, "M21 3v5h-5"],
  ["swap-horizontal", SwapHorizontalIcon, "M5 9h12M13.5 5.5 17 9l-3.5 3.5"],
  ["minus", MinusIcon, "M5 12h14"],
];

describe("icon batch P (image-node toolbar)", () => {
  it.each(BATCH_P)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 99 across sixteen batches", () => {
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
        BATCH_N.length +
        BATCH_O.length +
        BATCH_P.length,
    ).toBe(99);
  });
});

const BATCH_Q: Array<[string, IconComp, string]> = [
  ["bell", BellIcon, "M17.5 8.5a5.5 5.5 0 1 0-11 0"],
  ["mark-all-read", MarkAllReadIcon, "M3.5 12.5 6.5 15 12.5 9"],
  ["log-in", LogInIcon, "m14 16.5-4.5-4.5L14 7.5"],
  ["user-circle", UserCircleIcon, 'cx="12" cy="10" r="2.5"'],
  ["chalkboard", ChalkboardIcon, "M7.5 14 5 20M16.5 14 19 20"],
];

describe("icon batch Q (notifications + account)", () => {
  it.each(BATCH_Q)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 104 across seventeen batches", () => {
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
        BATCH_N.length +
        BATCH_O.length +
        BATCH_P.length +
        BATCH_Q.length,
    ).toBe(104);
  });
});

const BATCH_R: Array<[string, IconComp, string]> = [
  ["alert-circle", AlertCircleIcon, "M12 9.5v4.25"],
  ["cancel-circle", CancelCircleIcon, "M8.5 8.5 15.5 15.5M15.5 8.5 8.5 15.5"],
  ["verified-badge", VerifiedBadgeIcon, "M12 3.5 5.5 6V12"],
  ["eye-off", EyeOffIcon, "M4.5 4.5 19.5 19.5"],
  ["chevron-double", ChevronDoubleIcon, "m6 5 6 6 6-6"],
];

describe("icon batch R (feedback/status)", () => {
  it.each(BATCH_R)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 109 across eighteen batches", () => {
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
        BATCH_N.length +
        BATCH_O.length +
        BATCH_P.length +
        BATCH_Q.length +
        BATCH_R.length,
    ).toBe(109);
  });

  it("VerifiedBadgeIcon marks a [data-draw] stroke for self-draw", () => {
    expect(
      renderWithProviders(<VerifiedBadgeIcon />).container.querySelector("[data-draw]"),
    ).not.toBeNull();
  });
});

const BATCH_S: Array<[string, IconComp, string]> = [
  ["activity", ActivityIcon, "M22 12h-4l-3 9L9 3l-3 9H2"],
  ["trending-up", TrendingUpIcon, "M4 17 9.5 12 13 14.5 20 7"],
  ["trophy", TrophyIcon, "M6 4h12v5a6 6 0 0 1-12 0V4Z"],
  ["list-check", ListCheckIcon, "M2.5 12.8 5 15 8.5 8.5"],
  ["gamepad", GamepadIcon, "M6.5 10.5v3M5 12h3"],
];

describe("icon batch S (marketing/misc)", () => {
  it.each(BATCH_S)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 113 across nineteen batches", () => {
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
        BATCH_N.length +
        BATCH_O.length +
        BATCH_P.length +
        BATCH_Q.length +
        BATCH_R.length +
        BATCH_S.length +
        BATCH_T.length,
    ).toBe(121);
  });
});
