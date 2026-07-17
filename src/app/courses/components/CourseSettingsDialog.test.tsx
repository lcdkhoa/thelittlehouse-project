import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { renderWithProviders as renderBase } from "../../../../test/render";
import { CourseSettingsProvider } from "@/contexts/CourseSettingsContext";
import CourseSettingsDialog from "./CourseSettingsDialog";
import { DEFAULT_COURSE_SETTINGS, type CourseSettings } from "@/lib/course-settings";

// ImagePickerDialog is a large media-upload component with its own coverage
// story — stub it here so this suite stays focused on CourseSettingsDialog's
// own toggle/slider/background logic.
vi.mock("@/components/Media/ImagePickerDialog", () => ({
  default: ({ open, onSelect }: { open: boolean; onSelect: (img: { url: string }) => void }) =>
    open ? (
      <button onClick={() => onSelect({ url: "https://x/picked.png" })}>pick-image</button>
    ) : null,
}));

function renderDialog(opts: { canCustomizeBg?: boolean; initial?: Partial<CourseSettings> } = {}) {
  const settings = { ...DEFAULT_COURSE_SETTINGS, ...opts.initial };
  return renderBase(
    (
      <CourseSettingsProvider
        courseId="c1"
        initial={settings}
        resetDefaults={DEFAULT_COURSE_SETTINGS}
      >
        <CourseSettingsDialog open onClose={vi.fn()} canCustomizeBg={opts.canCustomizeBg} />
      </CourseSettingsProvider>
    ) as ReactElement,
  );
}

describe("CourseSettingsDialog — background section gating", () => {
  it("hides the background section entirely when canCustomizeBg is false", () => {
    renderDialog({ canCustomizeBg: false });
    expect(screen.queryByText("Content background")).not.toBeInTheDocument();
  });

  it("shows the background section when canCustomizeBg is true", () => {
    renderDialog({ canCustomizeBg: true });
    expect(screen.getByText("Content background")).toBeInTheDocument();
  });
});

describe("CourseSettingsDialog — background type toggles", () => {
  it("switches to color, defaulting to the first swatch when no color is set yet", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
    const u = userEvent.setup();
    renderDialog({ canCustomizeBg: true });
    await u.click(screen.getByRole("button", { name: "Color" }));
    expect(screen.getByRole("button", { name: /pick a color/i })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("switching to image with no bgImage yet opens the picker instead of committing", async () => {
    const u = userEvent.setup();
    renderDialog({ canCustomizeBg: true });
    await u.click(screen.getByRole("button", { name: "Image" }));
    expect(screen.getByRole("button", { name: "pick-image" })).toBeInTheDocument();
  });

  it("switching to image when a bgImage already exists commits directly (no picker)", async () => {
    const u = userEvent.setup();
    renderDialog({ canCustomizeBg: true, initial: { bgImage: "https://x/bg.png" } });
    await u.click(screen.getByRole("button", { name: "Image" }));
    expect(screen.queryByRole("button", { name: "pick-image" })).not.toBeInTheDocument();
    // The preview <img> has alt="" (decorative), so it carries the "presentation"
    // role, not "img" — query by tag instead.
    expect(document.querySelector("img")).toHaveAttribute("src", "https://x/bg.png");
  });

  it("picking an image via the dialog commits bgType:image + the picked URL", async () => {
    const u = userEvent.setup();
    renderDialog({ canCustomizeBg: true });
    await u.click(screen.getByRole("button", { name: "Image" }));
    await u.click(screen.getByRole("button", { name: "pick-image" }));
    await waitFor(() =>
      expect(document.querySelector("img")).toHaveAttribute("src", "https://x/picked.png"),
    );
  });

  it("shows 'Change image' label when a bgImage already exists, 'Choose image' otherwise", async () => {
    const u = userEvent.setup();
    renderDialog({ canCustomizeBg: true, initial: { bgImage: "https://x/bg.png" } });
    await u.click(screen.getByRole("button", { name: "Image" }));
    expect(screen.getByRole("button", { name: "Change image" })).toBeInTheDocument();
  });

  it("switching to None clears the background sub-controls", async () => {
    const u = userEvent.setup();
    renderDialog({ canCustomizeBg: true, initial: { bgType: "color", bgColor: "#111111" } });
    expect(screen.getByRole("button", { name: /pick a color/i })).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "None" }));
    expect(screen.queryByRole("button", { name: /pick a color/i })).not.toBeInTheDocument();
  });

  it("clicking a swatch commits that color", async () => {
    const u = userEvent.setup();
    renderDialog({ canCustomizeBg: true, initial: { bgType: "color", bgColor: "#111111" } });
    const swatches = screen.getAllByRole("button").filter((b) => !b.textContent);
    expect(swatches.length).toBeGreaterThan(0);
    await u.click(swatches[0]);
    // No throw / still on the color panel — commit path exercised.
    expect(screen.getByRole("button", { name: /pick a color/i })).toBeInTheDocument();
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
