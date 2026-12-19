import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createThemeSkin } from "@/styles/theme";
import ThemePreviewPanel from "./ThemePreviewPanel";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

function renderPreview(size?: "compact" | "large") {
  return render(
    <ThemeProvider theme={createThemeSkin("nha-nho")}>
      <ThemePreviewPanel skinName="Nhà nhỏ" size={size} />
    </ThemeProvider>,
  );
}

describe("ThemePreviewPanel", () => {
  it("renders compact preview by default", () => {
    renderPreview();
    expect(screen.getByTestId("theme-preview-compact")).toBeInTheDocument();
    expect(screen.queryByTestId("theme-preview-large")).not.toBeInTheDocument();
  });

  it("renders large playground kit with buttons, chips, input, alert, option rows, and h3 card", () => {
    renderPreview("large");
    expect(screen.getByTestId("theme-preview-large")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "themes.page.preview.cta" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "themes.page.preview.secondary" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "themes.customize.preview.ghostBtn" }),
    ).toBeInTheDocument();
    expect(screen.getByText("themes.page.preview.courseTag")).toBeInTheDocument();
    expect(screen.getByText("themes.customize.preview.levelChip")).toBeInTheDocument();
    expect(screen.getByLabelText("themes.customize.preview.inputLabel")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("themes.customize.preview.otherOption")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "themes.page.preview.courseTitle" }),
    ).toBeInTheDocument();
  });
});
