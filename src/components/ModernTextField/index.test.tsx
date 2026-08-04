import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import ModernTextField from "./index";

/**
 * `labelPlacement="above"` (the auth split-panel variant). The default must stay
 * byte-for-byte the floating MUI label every other form in the app relies on —
 * these tests exist to keep the opt-in genuinely opt-in.
 */

const inputFor = (name: RegExp | string) => screen.getByLabelText(name);

describe("ModernTextField — labelPlacement", () => {
  it("defaults to MUI's floating label (no caption label of our own)", () => {
    const { container } = renderWithProviders(<ModernTextField label="Email" />);
    expect(inputFor("Email")).toBeInTheDocument();
    // MUI's floating label is a <label> inside the form control, notched by the
    // fieldset legend; the "above" variant has no legend text.
    expect(container.querySelector("legend")?.textContent).toContain("Email");
  });

  it("above: ties the caption label to the input, so getByLabelText still finds it", () => {
    renderWithProviders(<ModernTextField label="Email" labelPlacement="above" />);
    const input = inputFor("Email");
    const label = document.querySelector("label");
    expect(label).toHaveAttribute("for", input.getAttribute("id"));
  });

  it("above: renders exactly ONE label — a leftover notched label would double it", () => {
    renderWithProviders(<ModernTextField label="Email" labelPlacement="above" />);
    expect(document.querySelectorAll("label")).toHaveLength(1);
  });

  it("above: honors a caller-supplied id instead of inventing one", () => {
    renderWithProviders(<ModernTextField id="my-email" label="Email" labelPlacement="above" />);
    expect(inputFor("Email")).toHaveAttribute("id", "my-email");
    expect(document.querySelector("label")).toHaveAttribute("for", "my-email");
  });

  it("above: still passes helperText through and wires aria-describedby", () => {
    renderWithProviders(
      <ModernTextField id="pw" label="Password" labelPlacement="above" helperText="At least 8" />,
    );
    expect(screen.getByText("At least 8")).toBeInTheDocument();
    expect(inputFor("Password").getAttribute("aria-describedby")).toBeTruthy();
  });

  it("above: password kind keeps its show/hide toggle", () => {
    renderWithProviders(
      <ModernTextField label="Password" kind="password" labelPlacement="above" />,
    );
    expect(inputFor("Password")).toHaveAttribute("type", "password");
    expect(screen.getAllByRole("button").length).toBeGreaterThan(0);
  });

  it("above: marks required fields (the caption owns the asterisk now)", () => {
    renderWithProviders(<ModernTextField label="Email" labelPlacement="above" required />);
    expect(document.querySelector("label")?.textContent).toContain("*");
    expect(inputFor(/Email/)).toBeRequired();
  });

  it("above with no label falls straight through — nothing to hoist", () => {
    renderWithProviders(<ModernTextField labelPlacement="above" placeholder="Search" />);
    expect(document.querySelectorAll("label")).toHaveLength(0);
    expect(screen.getByPlaceholderText("Search")).toBeInTheDocument();
  });
});
