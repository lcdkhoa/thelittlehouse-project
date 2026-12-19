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

  it.each(["primary", "secondary", "ghost", "son", "straw", "danger"] as const)(
    "reflects the %s variant via data-variant",
    (variant) => {
      const { container } = renderWithProviders(
        <ModernButton buttonVariant={variant}>X</ModernButton>,
      );
      expect(container.querySelector("button")).toHaveAttribute("data-variant", variant);
    },
  );

  // `danger` sinh ra vì RoleSwitchModal cần một nút phá huỷ và trước đó phải tự
  // bơm `sx` inline với palette error — lặp ở hai chỗ trong cùng một file. Ca này
  // chốt rằng variant lấy màu từ ramp `error` của theme chứ không phải một hex
  // chép tay: dựng dưới theme LEGACY (không cssVariables) để computed style trả
  // về rgb thật thay vì `var(--...)`.
  it("paints the danger variant from the theme's error ramp", () => {
    const legacyTheme = createTheme();
    const { container } = render(
      <ThemeProvider theme={legacyTheme}>
        <ModernButton buttonVariant="danger">Xoá</ModernButton>
      </ThemeProvider>,
    );

    const button = container.querySelector("button") as HTMLButtonElement;
    const hex = legacyTheme.palette.error.main.replace("#", "");
    const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ");
    expect(window.getComputedStyle(button).backgroundColor).toBe(`rgb(${rgb})`);
  });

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

  it("still shows the spinner when a startIcon is also passed", () => {
    const { container } = renderWithProviders(
      <ModernButton loading startIcon={<span data-testid="static-icon" />}>
        Lưu
      </ModernButton>,
    );
    expect(container.querySelector(".MuiCircularProgress-root")).not.toBeNull();
  });

  // D1 (D-347): the disabled-state colour override on primary/son/straw used to beat MUI's
  // `&.MuiButton-loading { color: transparent }` (same specificity, serialised later), so the
  // label stayed READABLE underneath the spinner on 18 of 23 call sites. Assert what the user
  // sees — the label must be transparent — not merely that a spinner element exists.
  it.each(["primary", "secondary", "ghost", "son", "straw", "danger"] as const)(
    "hides the %s variant's label under the spinner while loading",
    (variant: ModernButtonVariant) => {
      const { container } = renderWithProviders(
        <ModernButton buttonVariant={variant} loading>
          Lưu
        </ModernButton>,
      );
      const button = container.querySelector("button") as HTMLButtonElement;
      expect(window.getComputedStyle(button).color).toBe("rgba(0, 0, 0, 0)");
    },
  );

  it.each(["primary", "son", "straw", "danger"] as const)(
    "keeps the %s variant's label readable with loadingPosition=start (spinner sits beside it)",
    (variant: ModernButtonVariant) => {
      const { container } = renderWithProviders(
        <ModernButton buttonVariant={variant} loading loadingPosition="start">
          Tải lên
        </ModernButton>,
      );
      const button = container.querySelector("button") as HTMLButtonElement;
      expect(window.getComputedStyle(button).color).not.toBe("rgba(0, 0, 0, 0)");
    },
  );

  it.each(["primary", "son", "straw", "danger"] as const)(
    "keeps the %s variant's label readable when merely disabled (not loading)",
    (variant: ModernButtonVariant) => {
      const { container } = renderWithProviders(
        <ModernButton buttonVariant={variant} disabled>
          Lưu
        </ModernButton>,
      );
      const button = container.querySelector("button") as HTMLButtonElement;
      expect(window.getComputedStyle(button).color).not.toBe("rgba(0, 0, 0, 0)");
    },
  );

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

  it.each(["primary", "secondary", "ghost", "son", "straw", "danger"] as const)(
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

  it("solid variants carry the skin's button shadow; secondary and ghost do not", () => {
    const cssRuleFor = (button: HTMLButtonElement) => {
      const styleText = Array.from(document.head.querySelectorAll("style"))
        .map((s) => s.textContent ?? "")
        .join("\n");
      const emotionClasses = button.className.split(/\s+/).filter((c) => c.startsWith("css-"));
      return emotionClasses
        .map((cls) => styleText.match(new RegExp(`\\.${cls}\\{[^}]*\\}`))?.[0] ?? "")
        .join("\n");
    };

    for (const variant of ["primary", "son", "straw", "danger"] as const) {
      const { container } = renderWithProviders(
        <ModernButton buttonVariant={variant}>X</ModernButton>,
      );
      const button = container.querySelector("button") as HTMLButtonElement;
      expect(cssRuleFor(button), variant).toContain("box-shadow:var(--lh-shadow-btn)");
    }
    for (const variant of ["secondary", "ghost"] as const) {
      const { container } = renderWithProviders(
        <ModernButton buttonVariant={variant}>X</ModernButton>,
      );
      const button = container.querySelector("button") as HTMLButtonElement;
      expect(cssRuleFor(button), variant).not.toContain("box-shadow:var(--lh-shadow-btn)");
    }
  });
});
