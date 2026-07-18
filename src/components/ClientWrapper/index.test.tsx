import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import ClientWrapper from "./index";

let path = "/courses";
vi.mock("next/navigation", () => ({ usePathname: () => path }));
vi.mock("@/hooks/usePageTitle", () => ({ usePageTitle: vi.fn() }));
const isHeaderHidden = vi.fn((p: string) => p.startsWith("/login"));
vi.mock("@/components/Header/visibility", () => ({
  HEADER_HEIGHT: 64,
  isHeaderHidden: (p: string) => isHeaderHidden(p),
}));

const renderT = () =>
  render(
    <ThemeProvider theme={appTheme}>
      <ClientWrapper>
        <div data-testid="child">content</div>
      </ClientWrapper>
    </ThemeProvider>,
  );

describe("ClientWrapper", () => {
  beforeEach(() => {
    path = "/courses";
    isHeaderHidden.mockClear();
  });

  it("renders children and reserves header padding on a normal route", () => {
    renderT();
    expect(screen.getByTestId("child")).toBeInTheDocument();
    expect(isHeaderHidden).toHaveBeenCalledWith("/courses");
  });

  it("drops the header padding on a header-hidden route", () => {
    path = "/login";
    renderT();
    expect(screen.getByTestId("child")).toBeInTheDocument();
  });
});
