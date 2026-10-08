import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../../test/render";
import HubScopeNotice from "./HubScopeNotice";

describe("HubScopeNotice", () => {
  it("names the filtered class and links back to the unfiltered hub", () => {
    renderWithProviders(<HubScopeNotice courseTitle="English A2" />, { locale: "en" });
    expect(screen.getByText("Showing only: English A2")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Show all classes" })).toHaveAttribute(
      "href",
      "/teach/classroom",
    );
  });
});
