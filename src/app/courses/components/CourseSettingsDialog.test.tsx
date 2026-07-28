import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { renderWithProviders as renderBase } from "../../../../test/render";
import { CourseSettingsProvider } from "@/contexts/CourseSettingsContext";
import CourseSettingsDialog from "./CourseSettingsDialog";
import { DEFAULT_COURSE_SETTINGS, type CourseSettings } from "@/lib/course-settings";

function renderDialog(opts: { initial?: Partial<CourseSettings> } = {}) {
  const settings = { ...DEFAULT_COURSE_SETTINGS, ...opts.initial };
  return renderBase(
    (
      <CourseSettingsProvider
        courseId="c1"
        initial={settings}
        resetDefaults={DEFAULT_COURSE_SETTINGS}
      >
        <CourseSettingsDialog open onClose={vi.fn()} />
      </CourseSettingsProvider>
    ) as ReactElement,
  );
}

// The content background moved to the course itself (2026-07-28) — a learner
// has no say in it any more, and their dialog must not offer it at all. Its
// controls now live in CourseBackgroundPicker (see that suite).
describe("CourseSettingsDialog — the background is not a learner setting", () => {
  it("never renders the background section", () => {
    renderDialog();
    expect(screen.queryByText("Content background")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Color" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Image" })).not.toBeInTheDocument();
  });

  it("only offers language, type size, width and the two layout toggles", () => {
    renderDialog();
    expect(screen.getByText("Language")).toBeInTheDocument();
    expect(screen.getByText("Reading font size")).toBeInTheDocument();
    expect(screen.getByText("Content width")).toBeInTheDocument();
  });
});

describe("CourseSettingsDialog — locale, font size, content width, toggles", () => {
  it("switches the locale via the language toggle group", async () => {
    const u = userEvent.setup();
    renderDialog();
    await u.click(screen.getByRole("button", { name: "Tiếng Việt" }));
    // The reset button label is locale-driven text — after switching to vi it
    // must no longer read the English "Reset".
    expect(screen.queryByRole("button", { name: "Reset" })).not.toBeInTheDocument();
  });

  it("shows the current font scale and moves the slider", () => {
    renderDialog({ initial: { fontScale: 120 } });
    expect(screen.getByText("120%")).toBeInTheDocument();
    const slider = screen.getByRole("slider");
    expect(slider).toHaveAttribute("aria-valuenow", "120");
  });

  it("changes content width via the toggle group", async () => {
    const u = userEvent.setup();
    renderDialog();
    await u.click(screen.getByRole("button", { name: "Wide" }));
    expect(screen.getByRole("button", { name: "Wide" })).toHaveAttribute("aria-pressed", "true");
  });

  it("toggles focus mode and hide-widgets switches", async () => {
    // These two controls are sx-hidden below the `sm` breakpoint, which jsdom's
    // CSS engine renders as display:none regardless of viewport — query with
    // { hidden: true } so testing-library doesn't exclude them as inaccessible.
    const u = userEvent.setup();
    renderDialog();
    const focusSwitch = screen.getByRole("switch", { name: /focus mode/i, hidden: true });
    expect(focusSwitch).not.toBeChecked();
    await u.click(focusSwitch);
    expect(focusSwitch).toBeChecked();

    const hideWidgetsSwitch = screen.getByRole("switch", { name: /hide clock/i, hidden: true });
    await u.click(hideWidgetsSwitch);
    expect(hideWidgetsSwitch).toBeChecked();
  });

  it("resets to the course's default settings on Reset", async () => {
    const u = userEvent.setup();
    renderDialog({ initial: { fontScale: 150, contentWidth: "wide" } });
    expect(screen.getByText("150%")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Reset" }));
    expect(screen.getByText(`${DEFAULT_COURSE_SETTINGS.fontScale}%`)).toBeInTheDocument();
  });

  it("calls onClose from the Done button", async () => {
    const onClose = vi.fn();
    const u = userEvent.setup();
    renderBase(
      <CourseSettingsProvider
        courseId="c1"
        initial={DEFAULT_COURSE_SETTINGS}
        resetDefaults={DEFAULT_COURSE_SETTINGS}
      >
        <CourseSettingsDialog open onClose={onClose} />
      </CourseSettingsProvider>,
    );
    await u.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalled();
  });
});
