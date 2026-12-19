import { ThemeProvider } from "@mui/material/styles";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SHAPE } from "@/styles/default-shape";
import { createThemeSkin } from "@/styles/theme";
import ShapeControls from "./ShapeControls";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

function renderControls(props: {
  disabled?: boolean;
  onChange?: (patch: Record<string, unknown>) => void;
}) {
  const onChange = props.onChange ?? vi.fn();
  render(
    <ThemeProvider theme={createThemeSkin("nha-nho")}>
      <ShapeControls
        value={DEFAULT_SHAPE}
        onChange={onChange}
        disabled={props.disabled ?? false}
        idPrefix="test-shape"
      />
    </ThemeProvider>,
  );
  return { onChange };
}

describe("ShapeControls", () => {
  it("renders radius slider and 7 radiogroups, emitting patch on radio click", () => {
    const { onChange } = renderControls({});

    expect(screen.getByRole("slider", { name: "themes.customize.radius" })).toBeInTheDocument();
    expect(screen.getAllByRole("radiogroup")).toHaveLength(7);

    fireEvent.click(
      screen.getByRole("radio", { name: "themes.customize.buttonShapeOptions.pill" }),
    );
    expect(onChange).toHaveBeenCalledWith({ buttonShape: "pill" });
  });

  it("disables slider and radios when disabled=true", () => {
    const { onChange } = renderControls({ disabled: true });

    expect(screen.getByRole("slider", { name: "themes.customize.radius" })).toBeDisabled();
    const pill = screen.getByRole("radio", { name: "themes.customize.buttonShapeOptions.pill" });
    expect(pill).toBeDisabled();
    fireEvent.click(pill);
    expect(onChange).not.toHaveBeenCalled();
  });
});
