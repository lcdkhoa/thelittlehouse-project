import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import PlanBenefits, { type PlanBenefit } from "./PlanBenefits";

const benefits: PlanBenefit[] = [
  {
    key: "max_private_courses",
    category: "teaching",
    valueType: "number",
    unit: "course",
    value: 1000,
  },
  {
    key: "max_students_per_course",
    category: "teaching",
    valueType: "number",
    unit: "student",
    value: 999999,
  },
  { key: "autosave", category: "authoring", valueType: "boolean", unit: null, value: true },
  {
    key: "quiz_import_docx",
    category: "authoring",
    valueType: "boolean",
    unit: null,
    value: false,
  },
];

describe("PlanBenefits", () => {
  it("renders the plan name in the heading", () => {
    renderWithProviders(<PlanBenefits tier="ultra" benefits={benefits} />, { locale: "en" });
    expect(screen.getByText("Your ULTRA plan includes")).toBeInTheDocument();
  });

  it("renders a number value with a LOCALIZED unit, and a huge number as unlimited", () => {
    renderWithProviders(<PlanBenefits tier="ultra" benefits={benefits} />, { locale: "en" });
    // The registry unit key is "course"; the rendered unit must come from i18n.
    expect(screen.getByText("1000 courses")).toBeInTheDocument();
    // `pricing.unlimited` is lowercase in en.ts.
    expect(screen.getByText("unlimited")).toBeInTheDocument();
  });

  it("localizes the unit into Vietnamese", () => {
    renderWithProviders(<PlanBenefits tier="ultra" benefits={benefits} />, { locale: "vi" });
    expect(screen.getByText("1000 khoá")).toBeInTheDocument();
  });

  it("marks a disabled boolean feature as not included", () => {
    renderWithProviders(<PlanBenefits tier="ultra" benefits={benefits} />, { locale: "en" });
    expect(screen.getByText("Not included")).toBeInTheDocument();
  });

  it("groups features under their category headings, in registry order", () => {
    renderWithProviders(<PlanBenefits tier="ultra" benefits={benefits} />, { locale: "en" });
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Teaching", "Authoring"]);
  });

  it("links to the pricing comparison", () => {
    renderWithProviders(<PlanBenefits tier="free" benefits={benefits} />, { locale: "en" });
    expect(screen.getByRole("link", { name: /Compare plans/ })).toHaveAttribute("href", "/pricing");
  });

  it("shows in-use count on the student row", () => {
    const seatBenefit: PlanBenefit[] = [
      {
        key: "max_active_students",
        category: "teaching",
        valueType: "number",
        unit: "student",
        value: 50,
      },
    ];
    renderWithProviders(<PlanBenefits tier="premium" benefits={seatBenefit} seatsUsed={3} />, {
      locale: "en",
    });
    expect(screen.getByText(/3 in use/)).toBeInTheDocument();
  });
});
