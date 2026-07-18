import { describe, it, expect } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import ButtonWithLink from "./ButtonWithLink";

const renderT = (ui: React.ReactElement) =>
  render(<ThemeProvider theme={appTheme}>{ui}</ThemeProvider>);

describe("ButtonWithLink", () => {
  it("renders a link to the url that opens in a new tab by default", () => {
    renderT(
      <ButtonWithLink url="https://x.com" aria-label="go">
        <span>icon</span>
      </ButtonWithLink>,
    );
    const link = screen.getByRole("link", { name: "go" });
    expect(link).toHaveAttribute("href", "https://x.com");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("omits target when onTarget is false", () => {
    renderT(
      <ButtonWithLink url="/internal" onTarget={false} aria-label="in">
        <span>icon</span>
      </ButtonWithLink>,
    );
    const link = screen.getByRole("link", { name: "in" });
    expect(link).not.toHaveAttribute("target");
  });

  it("renders its children", () => {
    renderT(
      <ButtonWithLink url="/x" aria-label="c">
        <span data-testid="child" />
      </ButtonWithLink>,
    );
    expect(screen.getByTestId("child")).toBeInTheDocument();
  });
});
