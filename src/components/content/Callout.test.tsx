import { describe, expect, it } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import Callout, { type CalloutType } from "./Callout";

/**
 * Callout picks an icon + default label from a per-type config map, with a
 * `label` override and a fallback to the "info" config for an unknown type.
 * These are the real branches worth covering; the styling is derived from the
 * theme and not asserted.
 */
const renderT = (ui: React.ReactElement) =>
  render(<ThemeProvider theme={appTheme}>{ui}</ThemeProvider>);

describe("Callout", () => {
  it("renders its children", () => {
    renderT(<Callout>Body content here</Callout>);
    expect(screen.getByText("Body content here")).toBeInTheDocument();
  });

  it("defaults to the info type with a 'Note' label", () => {
    renderT(<Callout>x</Callout>);
    expect(screen.getByText("Note")).toBeInTheDocument();
  });

  it.each([
    ["tip", "Tip"],
    ["info", "Note"],
    ["warning", "Warning"],
    ["note", "Note"],
  ] as [CalloutType, string][])("uses the default label for type=%s", (type, label) => {
    renderT(<Callout type={type}>x</Callout>);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("prefers an explicit label over the type default", () => {
    renderT(
      <Callout type="warning" label="Danger">
        x
      </Callout>,
    );
    expect(screen.getByText("Danger")).toBeInTheDocument();
    expect(screen.queryByText("Warning")).not.toBeInTheDocument();
  });

  it("falls back to the info config for an unknown type", () => {
    renderT(<Callout type={"bogus" as CalloutType}>x</Callout>);
    expect(screen.getByText("Note")).toBeInTheDocument();
  });
});
