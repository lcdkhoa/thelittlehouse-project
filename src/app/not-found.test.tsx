import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import NotFound from "./not-found";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={(props.alt as string) ?? ""} />,
}));

describe("NotFound", () => {
  it("renders without any provider (server-action not-found tree)", () => {
    expect(() => render(<NotFound />)).not.toThrow();
    expect(screen.getByText(/you are lost/i)).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/");
  });

  it("renders inside the app theme (normal layout path)", () => {
    render(
      <ThemeProvider theme={appTheme}>
        <NotFound />
      </ThemeProvider>,
    );
    expect(screen.getByText(/go back home/i)).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/");
  });
});
