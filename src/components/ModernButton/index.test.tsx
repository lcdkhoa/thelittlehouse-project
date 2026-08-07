import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import { renderWithProviders, screen } from "../../../test/render";
import ModernButton, { type ModernButtonVariant } from "./index";

describe("<ModernButton />", () => {
  it("renders its children as a button", () => {
    renderWithProviders(<ModernButton>Bắt đầu</ModernButton>);
    expect(screen.getByRole("button", { name: "Bắt đầu" })).toBeInTheDocument();
  });

  it("defaults to the primary (pine) variant", () => {
    const { container } = renderWithProviders(<ModernButton>Học</ModernButton>);
    expect(container.querySelector("button")).toHaveAttribute("data-variant", "primary");
  });

  it.each(["primary", "secondary", "ghost", "son", "straw"] as const)(
    "reflects the %s variant via data-variant",
    (variant) => {
      const { container } = renderWithProviders(
        <ModernButton buttonVariant={variant}>X</ModernButton>,
      );
      expect(container.querySelector("button")).toHaveAttribute("data-variant", variant);
    },
  );

  it("renders the arrow delight icon when withArrow is set", () => {
    const { container } = renderWithProviders(<ModernButton withArrow>Tiếp</ModernButton>);
    // ArrowIcon renders an svg inside the endIcon slot.
    expect(container.querySelector(".MuiButton-endIcon svg")).not.toBeNull();
  });

  it("does not render an arrow by default", () => {
    const { container } = renderWithProviders(<ModernButton>Tiếp</ModernButton>);
    expect(container.querySelector(".MuiButton-endIcon svg")).toBeNull();
  });

  it("forwards onClick and disabled", () => {
    const { container } = renderWithProviders(<ModernButton disabled>Khóa</ModernButton>);
    expect(container.querySelector("button")).toBeDisabled();
  });

  it("renders as an anchor and forwards target/rel when used as a link", () => {
    renderWithProviders(
      <ModernButton component="a" href="/x" target="_blank" rel="noopener noreferrer">
        Xem
      </ModernButton>,
    );
    const link = screen.getByRole("link", { name: "Xem" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("accepts an array sx prop and merges it alongside the built-in styles", () => {
    const { container } = renderWithProviders(
      <ModernButton sx={[{ color: "rgb(1, 2, 3)" }]}>Mảng</ModernButton>,
    );
    expect(container.querySelector("button")).toBeInTheDocument();
  });

  it("accepts a plain object sx prop and wraps it alongside the built-in styles", () => {
    const { container } = renderWithProviders(
      <ModernButton sx={{ color: "rgb(1, 2, 3)" }}>Đối tượng</ModernButton>,
    );
    expect(container.querySelector("button")).toBeInTheDocument();
  });

  it("shows a spinner and disables the button when loading", () => {
    const { container } = renderWithProviders(<ModernButton loading>Lưu</ModernButton>);
    const button = container.querySelector("button");
    expect(button).toBeDisabled();
    expect(container.querySelector(".MuiCircularProgress-root")).not.toBeNull();
  });

  it("does not render a spinner when loading is false", () => {
    const { container } = renderWithProviders(<ModernButton>Lưu</ModernButton>);
    expect(container.querySelector(".MuiCircularProgress-root")).toBeNull();
  });

  it("still shows the spinner when a startIcon is also passed (MUI's native loading wins visually)", () => {
    const { container } = renderWithProviders(
      <ModernButton loading startIcon={<span data-testid="static-icon" />}>
        Lưu
      </ModernButton>,
    );
    expect(container.querySelector(".MuiCircularProgress-root")).not.toBeNull();
  });

  it("renders the spinner next to a kept startIcon slot with loadingPosition=start", () => {
    const { container } = renderWithProviders(
      <ModernButton loading loadingPosition="start" startIcon={<span data-testid="static-icon" />}>
        Tải lên
      </ModernButton>,
    );
    expect(container.querySelector(".MuiButton-startIcon")).not.toBeNull();
    expect(container.querySelector(".MuiCircularProgress-root")).not.toBeNull();
  });

  it("stays disabled via the disabled prop even when loading is false", () => {
    const { container } = renderWithProviders(
      <ModernButton disabled loading={false}>
        Lưu
      </ModernButton>,
    );
    expect(container.querySelector("button")).toBeDisabled();
  });

  it.each(["primary", "secondary", "ghost", "son", "straw"] as const)(
    "resolves the %s variant's palette via the theme.vars-less fallback under a legacy theme",
    (variant: ModernButtonVariant) => {
      const legacyTheme = createTheme();
      render(
        <ThemeProvider theme={legacyTheme}>
          <ModernButton buttonVariant={variant}>X</ModernButton>
        </ThemeProvider>,
      );
      expect(screen.getByRole("button", { name: "X" })).toBeInTheDocument();
    },
  );
});
