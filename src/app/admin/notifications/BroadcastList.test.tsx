import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import BroadcastList from "./BroadcastList";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const item = (over = {}) => ({
  id: "n1",
  type: "SYSTEM",
  title: "Maintenance tonight",
  publishAt: new Date("2026-07-01T00:00:00Z").toISOString(),
  expiresAt: null,
  ...over,
});

const renderT = (items: ReturnType<typeof item>[]) =>
  render(
    <ThemeProvider theme={appTheme}>
      <BroadcastList items={items} />
    </ThemeProvider>,
  );

describe("BroadcastList", () => {
  it("shows the empty message with no broadcasts", () => {
    renderT([]);
    expect(screen.getByText("admin.notifications.none")).toBeInTheDocument();
  });

  it("renders each broadcast with its type chip and title", () => {
    renderT([item(), item({ id: "n2", type: "MARKETING", title: "Summer sale" })]);
    expect(screen.getByText("Maintenance tonight")).toBeInTheDocument();
    expect(screen.getByText("Summer sale")).toBeInTheDocument();
    expect(screen.getByText("admin.notifications.typeSystem")).toBeInTheDocument();
    expect(screen.getByText("admin.notifications.typeMarketing")).toBeInTheDocument();
  });

  it("renders a table with the three column headers", () => {
    renderT([item()]);
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText("admin.notifications.colSentAt")).toBeInTheDocument();
    expect(screen.getByText("admin.notifications.colTitle")).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "admin.notifications.type" }),
    ).toBeInTheDocument();
  });
});
