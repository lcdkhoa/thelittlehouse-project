import { describe, it, expect } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import AuthShell from "./AuthShell";

const renderT = (ui: React.ReactElement) =>
  render(<ThemeProvider theme={appTheme}>{ui}</ThemeProvider>);

describe("AuthShell", () => {
  it("renders the title, subtitle, children and footer", () => {
    renderT(
      <AuthShell title="Sign in" subtitle="Welcome back" footer={<span>Footer</span>}>
        <button>Submit</button>
      </AuthShell>,
    );
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByText("Welcome back")).toBeInTheDocument();
    expect(screen.getByText("Footer")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit" })).toBeInTheDocument();
  });

  it("omits subtitle and footer when not provided", () => {
    renderT(
      <AuthShell title="Only title">
        <span>body</span>
      </AuthShell>,
    );
    expect(screen.getByRole("heading", { name: "Only title" })).toBeInTheDocument();
    expect(screen.getByText("body")).toBeInTheDocument();
  });
});
