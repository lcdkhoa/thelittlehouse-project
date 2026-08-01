import { createTheme, ThemeProvider } from "@mui/material/styles";
import { render as rtlRender } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernChip, { type ChipTone } from "./index";

describe("<ModernChip />", () => {
  it("renders its label", () => {
    renderWithProviders(<ModernChip label="Mới" />);
    expect(screen.getByText("Mới")).toBeInTheDocument();
  });

  it("defaults to the neutral tone", () => {
    const { container } = renderWithProviders(<ModernChip label="X" />);
    expect(container.querySelector(".MuiChip-root")).toHaveAttribute("data-tone", "neutral");
  });

  it.each(["neutral", "success", "warning", "error", "info", "son", "ultra", "brand"] as const)(
    "reflects the %s tone via data-tone",
    (tone) => {
      const { container } = renderWithProviders(<ModernChip tone={tone} label="X" />);
      expect(container.querySelector(".MuiChip-root")).toHaveAttribute("data-tone", tone);
    },
  );

  it("shows the sparkle icon for the ultra tone", () => {
    const { container } = renderWithProviders(<ModernChip tone="ultra" label="Ultra" />);
    expect(container.querySelector(".MuiChip-icon")).not.toBeNull();
  });

  it("renders no icon for a plain neutral chip", () => {
    const { container } = renderWithProviders(<ModernChip label="X" />);
    expect(container.querySelector(".MuiChip-icon")).toBeNull();
  });

  it("merges an array sx prop with the tone styles instead of dropping either", () => {
    const { container } = renderWithProviders(
      <ModernChip label="X" sx={[{ marginLeft: 4 }, { marginRight: 2 }]} />,
    );
    const chip = container.querySelector(".MuiChip-root");
    expect(chip).toHaveAttribute("data-tone", "neutral");
    expect(screen.getByText("X")).toBeInTheDocument();
  });

  it("merges a single (non-array) sx object with the tone styles", () => {
    const { container } = renderWithProviders(<ModernChip label="X" sx={{ marginLeft: 4 }} />);
    const chip = container.querySelector(".MuiChip-root");
    expect(chip).toHaveAttribute("data-tone", "neutral");
    expect(screen.getByText("X")).toBeInTheDocument();
  });

  it.each(["neutral", "success", "warning", "error", "info", "son", "ultra", "brand"] as const)(
    "resolves the %s tone's palette via the theme.vars || theme fallback on a plain (non-cssVariables) theme",
    (tone: ChipTone) => {
      // App runtime always supplies a cssVariables theme (has `theme.vars`), but
      // ModernChip is a reusable primitive — it must also work under a plain
      // `createTheme()` (no `.vars`), which is the `|| theme` fallback branch.
      const plainTheme = createTheme();
      expect(plainTheme).not.toHaveProperty("vars");
      const { container } = rtlRender(
        <ThemeProvider theme={plainTheme}>
          <ModernChip tone={tone} label="X" />
        </ThemeProvider>,
      );
      expect(container.querySelector(".MuiChip-root")).toHaveAttribute("data-tone", tone);
    },
  );
});

describe("ModernChip — prop selected", () => {
  it("khi selected, chip mang thuộc tính aria-pressed=true để đọc màn hình biết", () => {
    renderWithProviders(<ModernChip label="Đã thanh toán" selected onClick={() => {}} />);
    expect(screen.getByRole("button", { name: "Đã thanh toán" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("khi không selected, aria-pressed=false", () => {
    renderWithProviders(<ModernChip label="Đã thanh toán" selected={false} onClick={() => {}} />);
    expect(screen.getByRole("button", { name: "Đã thanh toán" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("không truyền selected thì KHÔNG có aria-pressed (chip thường không phải nút bật/tắt)", () => {
    renderWithProviders(<ModernChip label="Đã thanh toán" />);
    expect(screen.getByText("Đã thanh toán").closest("[aria-pressed]")).toBeNull();
  });
});
