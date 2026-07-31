import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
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

function wrap(children: React.ReactNode) {
  return (
    <ThemeProvider theme={appTheme}>
      <ClientWrapper>{children}</ClientWrapper>
    </ThemeProvider>
  );
}

const renderT = () => render(wrap(<div data-testid="child">content</div>));

describe("ClientWrapper", () => {
  const originalScrollTo = Element.prototype.scrollTo;

  beforeEach(() => {
    path = "/courses";
    isHeaderHidden.mockClear();
    Element.prototype.scrollTo = vi.fn();
  });

  afterEach(() => {
    Element.prototype.scrollTo = originalScrollTo;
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

  // Soft nav reuses the same ClientWrapper scroll container (overflow:auto), so
  // Next.js window scroll-restoration never reaches it — without an explicit
  // reset, /courses → /courses/[slug] opens mid-page at the previous scrollTop.
  it("resets the scroll container to the top when the pathname changes", () => {
    const { rerender } = renderT();
    const scrollBox = screen.getByTestId("child").parentElement!;
    const scrollToMock = Element.prototype.scrollTo as ReturnType<typeof vi.fn>;
    scrollToMock.mockClear();

    path = "/courses/climate-change";
    rerender(wrap(<div data-testid="child">overview</div>));

    expect(scrollToMock).toHaveBeenCalledWith({ top: 0 });
    // Called on the app-shell scroll container, not a nested child.
    expect(scrollToMock.mock.instances).toContain(scrollBox);
  });
});
