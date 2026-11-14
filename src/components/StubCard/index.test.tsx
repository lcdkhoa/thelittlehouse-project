import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import StubCard from "./index";

describe("StubCard", () => {
  it("renders body and stub", () => {
    renderWithProviders(
      <StubCard tone="plain" stub={<span>Tear off</span>}>
        <p>Card body</p>
      </StubCard>,
    );

    expect(screen.getByText("Card body")).toBeInTheDocument();
    expect(screen.getByText("Tear off")).toBeInTheDocument();
    expect(screen.getByTestId("stub-card-stub")).toBeInTheDocument();
  });

  it("foil tone marks the stub as foil", () => {
    renderWithProviders(
      <StubCard tone="foil" plan="ultra" stub={<span>Stub content</span>}>
        <p>Card body</p>
      </StubCard>,
    );

    expect(screen.getByTestId("stub-card-stub")).toHaveAttribute("data-tone", "foil");
  });

  it("plain tone marks the stub as plain", () => {
    renderWithProviders(
      <StubCard tone="plain" stub={<span>Stub content</span>}>
        <p>Card body</p>
      </StubCard>,
    );

    expect(screen.getByTestId("stub-card-stub")).toHaveAttribute("data-tone", "plain");
  });

  it("exposes aria-label", () => {
    renderWithProviders(
      <StubCard tone="stamp" aria-label="Membership card" stub={<span>Stub content</span>}>
        <p>Card body</p>
      </StubCard>,
    );

    expect(screen.getByRole("region", { name: "Membership card" })).toBeInTheDocument();
  });
});
