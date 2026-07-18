import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import ActionButton from "./ActionButton";

const renderT = (ui: React.ReactElement) =>
  render(<ThemeProvider theme={appTheme}>{ui}</ThemeProvider>);

describe("ActionButton", () => {
  it("renders the default primary variant with its label", () => {
    renderT(<ActionButton>Go</ActionButton>);
    expect(screen.getByRole("button", { name: "Go" })).toBeInTheDocument();
  });

  it("renders the secondary and danger variants", () => {
    const { rerender } = renderT(<ActionButton buttonVariant="secondary">S</ActionButton>);
    expect(screen.getByRole("button", { name: "S" })).toBeInTheDocument();
    rerender(
      <ThemeProvider theme={appTheme}>
        <ActionButton buttonVariant="danger">D</ActionButton>
      </ThemeProvider>,
    );
    expect(screen.getByRole("button", { name: "D" })).toBeInTheDocument();
  });

  it("forwards onClick and disabled", () => {
    const onClick = vi.fn();
    renderT(
      <ActionButton onClick={onClick} disabled>
        X
      </ActionButton>,
    );
    const btn = screen.getByRole("button", { name: "X" });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("accepts an sx array as well as an sx object", () => {
    const { rerender } = renderT(<ActionButton sx={{ mt: 2 }}>A</ActionButton>);
    expect(screen.getByRole("button", { name: "A" })).toBeInTheDocument();
    rerender(
      <ThemeProvider theme={appTheme}>
        <ActionButton sx={[{ mt: 2 }, { mb: 1 }]}>B</ActionButton>
      </ThemeProvider>,
    );
    expect(screen.getByRole("button", { name: "B" })).toBeInTheDocument();
  });
});
