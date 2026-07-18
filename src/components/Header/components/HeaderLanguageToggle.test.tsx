import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import HeaderLanguageToggle from "./HeaderLanguageToggle";

const setLocale = vi.fn();
let locale = "en";
vi.mock("@/contexts/LocaleContext", () => ({
  useLocale: () => ({ locale, setLocale, t: (k: string) => k }),
}));

const renderT = () =>
  render(
    <ThemeProvider theme={appTheme}>
      <HeaderLanguageToggle />
    </ThemeProvider>,
  );

describe("HeaderLanguageToggle", () => {
  beforeEach(() => {
    setLocale.mockClear();
    locale = "en";
  });

  it("renders an EN and VI button, marking the active one", () => {
    renderT();
    const en = screen.getByRole("button", { name: "EN" });
    const vi_ = screen.getByRole("button", { name: "VI" });
    expect(en).toHaveAttribute("aria-pressed", "true");
    expect(vi_).toHaveAttribute("aria-pressed", "false");
  });

  it("switches locale when clicking the inactive language", () => {
    renderT();
    fireEvent.click(screen.getByRole("button", { name: "VI" }));
    expect(setLocale).toHaveBeenCalledWith("vi");
  });

  it("does nothing when clicking the already-active language", () => {
    renderT();
    fireEvent.click(screen.getByRole("button", { name: "EN" }));
    expect(setLocale).not.toHaveBeenCalled();
  });
});
