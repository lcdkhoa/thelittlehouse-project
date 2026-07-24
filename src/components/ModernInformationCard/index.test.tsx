import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ModernInformationCard from "./index";

describe("ModernInformationCard", () => {
  it("renders the title and body children", () => {
    render(
      <ModernInformationCard title="Chi tiết">
        <p>Nội dung body</p>
      </ModernInformationCard>,
    );
    expect(screen.getByText("Chi tiết")).toBeInTheDocument();
    expect(screen.getByText("Nội dung body")).toBeInTheDocument();
  });

  it("renders the icon when provided", () => {
    render(
      <ModernInformationCard title="Có icon" icon={<svg data-testid="lead-icon" />}>
        <span>x</span>
      </ModernInformationCard>,
    );
    expect(screen.getByTestId("lead-icon")).toBeInTheDocument();
  });

  it("does not render an icon slot when icon is omitted", () => {
    render(
      <ModernInformationCard title="Không icon">
        <span>x</span>
      </ModernInformationCard>,
    );
    expect(screen.queryByTestId("lead-icon")).not.toBeInTheDocument();
  });

  it("renders the actions footer when provided", () => {
    render(
      <ModernInformationCard title="T" actions={<button>Nút footer</button>}>
        <span>x</span>
      </ModernInformationCard>,
    );
    expect(screen.getByRole("button", { name: "Nút footer" })).toBeInTheDocument();
  });

  it("omits the actions footer when not provided", () => {
    render(
      <ModernInformationCard title="T">
        <span>body-only</span>
      </ModernInformationCard>,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
