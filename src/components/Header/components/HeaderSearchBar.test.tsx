import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import HeaderSearchBar from "./HeaderSearchBar";

const push = vi.fn();
let params = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => params,
}));
vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const renderT = ({ width }: { width?: number } = {}) =>
  render(
    <ThemeProvider theme={appTheme}>
      <HeaderSearchBar width={width} />
    </ThemeProvider>,
  );

describe("HeaderSearchBar", () => {
  beforeEach(() => {
    push.mockClear();
    params = new URLSearchParams();
  });

  it("initialises the input from the q search param", () => {
    params = new URLSearchParams("q=maths");
    renderT();
    expect(screen.getByDisplayValue("maths")).toBeInTheDocument();
  });

  it("navigates to /courses with the trimmed query on submit", () => {
    renderT();
    const input = screen.getByPlaceholderText("courses.index.searchPlaceholder");
    fireEvent.change(input, { target: { value: "  physics  " } });
    fireEvent.submit(input.closest("form")!);
    expect(push).toHaveBeenCalledWith("/courses?q=physics");
  });

  it("drops the q param when submitting an empty query", () => {
    params = new URLSearchParams("q=old");
    renderT();
    const input = screen.getByDisplayValue("old");
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.submit(input.closest("form")!);
    expect(push).toHaveBeenCalledWith("/courses?");
  });

  it("clears the query via the clear button", () => {
    params = new URLSearchParams("q=old");
    renderT();
    fireEvent.click(screen.getByRole("button"));
    expect(push).toHaveBeenCalledWith("/courses?");
    expect(screen.queryByDisplayValue("old")).not.toBeInTheDocument();
  });

  it("renders the search form without a width prop (existing behaviour)", () => {
    renderT();
    const input = screen.getByPlaceholderText("courses.index.searchPlaceholder");
    expect(input.closest("form")).not.toBeNull();
  });

  it("renders when given an explicit width", () => {
    renderT({ width: 240 });
    const input = screen.getByPlaceholderText("courses.index.searchPlaceholder");
    const form = input.closest("form");
    expect(form).not.toBeNull();
    fireEvent.change(input, { target: { value: "bio" } });
    fireEvent.submit(form!);
    expect(push).toHaveBeenCalledWith("/courses?q=bio");
  });
});
