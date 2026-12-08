import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";
import LastEditedText from "./LastEditedText";

describe("LastEditedText", () => {
  it("renders 'bởi bạn' when actor matches viewerId and formats date in Vietnam time", () => {
    renderWithProviders(
      <LastEditedText
        lastEdited={{ at: "2026-12-07T17:30:00Z", by: { id: "u1", name: "Lan" } }}
        viewerId="u1"
      />,
      { locale: "vi" },
    );
    expect(screen.getByText("Sửa lần cuối 08/12/2026 · bởi bạn")).toBeInTheDocument();
  });

  it("renders actor name when edited by someone else", () => {
    renderWithProviders(
      <LastEditedText
        lastEdited={{ at: "2026-12-07T17:30:00Z", by: { id: "u2", name: "Lan" } }}
        viewerId="u1"
      />,
      { locale: "vi" },
    );
    expect(screen.getByText("Sửa lần cuối 08/12/2026 · bởi Lan")).toBeInTheDocument();
  });

  it("omits actor when by is null", () => {
    renderWithProviders(
      <LastEditedText lastEdited={{ at: "2026-12-07T17:30:00Z", by: null }} viewerId="u1" />,
      { locale: "vi" },
    );
    expect(screen.getByText("Sửa lần cuối 08/12/2026")).toBeInTheDocument();
  });

  it("includes time in Vietnam timezone when withTime is true", () => {
    renderWithProviders(
      <LastEditedText
        lastEdited={{ at: "2026-12-07T17:30:00Z", by: { id: "u1", name: "Lan" } }}
        viewerId="u1"
        withTime
      />,
      { locale: "vi" },
    );
    expect(
      screen.getByText(/00:30.*08\/12\/2026.*bởi bạn|08\/12\/2026.*00:30.*bởi bạn/),
    ).toBeInTheDocument();
  });

  it("renders English strings in en locale", () => {
    renderWithProviders(
      <LastEditedText
        lastEdited={{ at: "2026-12-07T17:30:00Z", by: { id: "u1", name: "Lan" } }}
        viewerId="u1"
      />,
      { locale: "en" },
    );
    expect(screen.getByText("Last edited 12/08/2026 · by you")).toBeInTheDocument();
  });
});
