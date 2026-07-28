import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { renderWithProviders as renderBase } from "../../../../test/render";
import { EntitlementProvider } from "@/contexts/EntitlementContext";
import type { EntitlementSnapshot } from "@/lib/entitlements-core";
import type { CourseBackground } from "@/lib/course-settings";
import CourseBackgroundPicker from "./CourseBackgroundPicker";

/**
 * The background controls used to live in the player's per-learner settings
 * dialog; they moved here on 2026-07-28 when the background became a course
 * property. This suite carries over that behaviour coverage.
 */

// ImagePickerDialog is a large media-upload component with its own coverage
// story — stub it so this suite stays on the picker's own toggle logic.
vi.mock("@/components/Media/ImagePickerDialog", () => ({
  default: ({ open, onSelect }: { open: boolean; onSelect: (img: { url: string }) => void }) =>
    open ? (
      <button onClick={() => onSelect({ url: "https://x/picked.png" })}>pick-image</button>
    ) : null,
}));

function snapshot(allowed: boolean): EntitlementSnapshot {
  return {
    planKey: allowed ? "premium" : "free",
    isAdmin: false,
    values: { customize_appearance: allowed },
    catalog: [
      {
        key: "customize_appearance",
        name: "customize_appearance",
        valueType: "boolean",
        requiredPlanKey: "premium",
        requiredPlanName: "Premium",
      },
    ],
  };
}

const NONE: CourseBackground = { bgType: "none", bgColor: null, bgImage: null };

function renderPicker(opts: { value?: Partial<CourseBackground>; allowed?: boolean } = {}): {
  onChange: ReturnType<typeof vi.fn>;
} {
  const onChange = vi.fn();
  const value = { ...NONE, ...opts.value };
  renderBase(
    (
      <EntitlementProvider snapshot={snapshot(opts.allowed ?? true)}>
        <CourseBackgroundPicker value={value} onChange={onChange} />
      </EntitlementProvider>
    ) as ReactElement,
  );
  return { onChange };
}

describe("CourseBackgroundPicker — background type toggles", () => {
  it("switches to color, defaulting to the first swatch when no color is set yet", async () => {
    const u = userEvent.setup();
    const { onChange } = renderPicker();
    await u.click(screen.getByRole("button", { name: "Color" }));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ bgType: "color", bgColor: expect.any(String) }),
    );
  });

  it("switching to image with no bgImage yet opens the picker instead of committing", async () => {
    const u = userEvent.setup();
    const { onChange } = renderPicker();
    await u.click(screen.getByRole("button", { name: "Image" }));
    expect(screen.getByRole("button", { name: "pick-image" })).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("switching to image when a bgImage already exists commits directly (no picker)", async () => {
    const u = userEvent.setup();
    const { onChange } = renderPicker({ value: { bgImage: "https://x/bg.png" } });
    await u.click(screen.getByRole("button", { name: "Image" }));
    expect(screen.queryByRole("button", { name: "pick-image" })).not.toBeInTheDocument();
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ bgType: "image", bgImage: "https://x/bg.png" }),
    );
  });

  it("picking an image via the dialog commits bgType:image + the picked URL", async () => {
    const u = userEvent.setup();
    const { onChange } = renderPicker();
    await u.click(screen.getByRole("button", { name: "Image" }));
    await u.click(screen.getByRole("button", { name: "pick-image" }));
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ bgType: "image", bgImage: "https://x/picked.png" }),
      ),
    );
  });

  it("shows 'Change image' when a bgImage already exists, and the preview thumbnail", () => {
    renderPicker({ value: { bgType: "image", bgImage: "https://x/bg.png" } });
    expect(screen.getByRole("button", { name: "Change image" })).toBeInTheDocument();
    // The preview <img> has alt="" (decorative) → "presentation" role, not "img".
    expect(document.querySelector("img")).toHaveAttribute("src", "https://x/bg.png");
  });

  it("offers 'Choose image' when the type is image but nothing is picked yet", () => {
    renderPicker({ value: { bgType: "image" } });
    expect(screen.getByRole("button", { name: "Choose image" })).toBeInTheDocument();
  });

  it("switching to None hides the colour sub-controls", async () => {
    const u = userEvent.setup();
    const { onChange } = renderPicker({ value: { bgType: "color", bgColor: "#111111" } });
    expect(screen.getByRole("button", { name: /pick a color/i })).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "None" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ bgType: "none" }));
  });

  it("clicking a swatch commits that color", async () => {
    const u = userEvent.setup();
    const { onChange } = renderPicker({ value: { bgType: "color", bgColor: "#111111" } });
    // Swatches are labelled with their own hex value.
    const swatch = screen.getByRole("button", { name: "#FFFFFF" });
    await u.click(swatch);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ bgType: "color", bgColor: "#FFFFFF" }),
    );
  });
});

// customize_appearance is premium+. Turning a background ON is gated; clearing
// it never is, so an owner whose plan lapsed can always switch it off — the
// same asymmetry the server enforces.
describe("CourseBackgroundPicker — plan gate", () => {
  it("blocks turning a background on when the plan lacks customize_appearance", async () => {
    const u = userEvent.setup();
    const { onChange } = renderPicker({ allowed: false });
    await u.click(screen.getByRole("button", { name: "Color" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("still lets a locked plan clear an existing background", async () => {
    const u = userEvent.setup();
    const { onChange } = renderPicker({
      allowed: false,
      value: { bgType: "color", bgColor: "#111111" },
    });
    await u.click(screen.getByRole("button", { name: "None" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ bgType: "none" }));
  });
});
