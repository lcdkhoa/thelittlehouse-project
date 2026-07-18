import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import NotFound from "./not-found";

let isMobile = false;
vi.mock("@/contexts/DeviceContext", () => ({ useDevice: () => ({ isMobile }) }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={(props.alt as string) ?? ""} />,
}));

const renderT = () =>
  render(
    <ThemeProvider theme={appTheme}>
      <NotFound />
    </ThemeProvider>,
  );

describe("NotFound", () => {
  beforeEach(() => {
    isMobile = false;
  });

  it("renders the lost message and a home link (desktop)", () => {
    renderT();
    expect(screen.getByText(/you are lost/i)).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/");
  });

  it("renders in the mobile layout too", () => {
    isMobile = true;
    renderT();
    expect(screen.getByText(/go back home/i)).toBeInTheDocument();
  });
});
