import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import LocaleContent from "./LocaleContent";

describe("<LocaleContent />", () => {
  it("renders its children when locale matches", () => {
    renderWithProviders(<LocaleContent locale="vi">Xin chào</LocaleContent>, { locale: "vi" });
    expect(screen.getByText("Xin chào")).toBeInTheDocument();
  });

  it("renders nothing when locale does not match", () => {
    renderWithProviders(<LocaleContent locale="vi">Xin chào</LocaleContent>, { locale: "en" });
    expect(screen.queryByText("Xin chào")).not.toBeInTheDocument();
  });
});
