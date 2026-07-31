import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, userEvent } from "../../../../test/render";
import GuestGate from "./GuestGate";

// Keys-as-text so assertions don't depend on the English copy.
vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en", setLocale: () => {} }),
  LocaleProvider: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@/components/Header/components/UtilityControls", () => ({
  default: () => <div data-testid="utility" />,
}));

const base = {
  courseTitle: "Climate Course",
  loginHref: "/login?next=%2Fcourses%2Fx%2Flearn%3Fshare%3Dtok",
  onEnter: vi.fn(),
};

beforeAll(() => {
  // jsdom implements neither play() nor pause(); the shared MascotVideo calls both.
  window.HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  window.HTMLMediaElement.prototype.pause = vi.fn();
});

beforeEach(() => {
  vi.clearAllMocks();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia;
});

describe("GuestGate (D-237)", () => {
  it("shows the landing top bar (brand logo + language switch)", () => {
    render(<GuestGate {...base} hydrated />);
    expect(screen.getByAltText("Ngôi Nhà Nhỏ")).toBeInTheDocument();
    expect(screen.getByText("Ngôi Nhà Nhỏ")).toBeInTheDocument();
    expect(screen.getByTestId("utility")).toBeInTheDocument();
  });

  it("shows a spinner (never the stale choice) until hydrated", () => {
    render(<GuestGate {...base} hydrated={false} />);
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(screen.queryByText("guest.entry.heading")).not.toBeInTheDocument();
  });

  it("offers sign-in (correct href) and continue-as-guest once hydrated", () => {
    render(<GuestGate {...base} hydrated />);
    expect(screen.getByText("guest.entry.heading")).toBeInTheDocument();
    expect(screen.getByText("Climate Course")).toBeInTheDocument();
    expect(screen.getByText("guest.entry.haveAccount").closest("a")).toHaveAttribute(
      "href",
      base.loginHref,
    );
    expect(screen.getByText("guest.entry.asGuest")).toBeInTheDocument();
  });

  it("renders the full-figure mascot beside the card (no cropped green scrim)", () => {
    render(<GuestGate {...base} hydrated />);
    // The shared MascotFigure exposes the clip via an accessible label so the
    // teacher character is present, not the old cover-cropped/scrim-hidden one.
    expect(screen.getByLabelText(/mascot/i).tagName).toBe("VIDEO");
  });

  it("continues to the name step and calls onEnter with the typed name", async () => {
    const user = userEvent.setup();
    render(<GuestGate {...base} hydrated />);
    await user.click(screen.getByText("guest.entry.asGuest"));
    // Name step replaces the choice step.
    expect(screen.getByText("guest.entry.nameHeading")).toBeInTheDocument();
    await user.type(screen.getByLabelText("guest.entry.nameLabel"), "Minh Anh");
    await user.click(screen.getByText("guest.entry.start"));
    expect(base.onEnter).toHaveBeenCalledWith("Minh Anh");
  });

  it("disables the start button on an empty name", async () => {
    const user = userEvent.setup();
    render(<GuestGate {...base} hydrated />);
    await user.click(screen.getByText("guest.entry.asGuest"));
    expect(screen.getByText("guest.entry.start").closest("button")).toBeDisabled();
    expect(base.onEnter).not.toHaveBeenCalled();
  });

  it("can go back from the name step to the choice step", async () => {
    const user = userEvent.setup();
    render(<GuestGate {...base} hydrated />);
    await user.click(screen.getByText("guest.entry.asGuest"));
    await user.click(screen.getByText("guest.entry.back"));
    expect(screen.getByText("guest.entry.haveAccount")).toBeInTheDocument();
  });
});
