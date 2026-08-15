import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import AudienceFits from "./AudienceFits";
import { LANDING_COPY, type LandingFit } from "./content";

/** Dải "Hợp với lớp nào?" (D-388). */

const fits = LANDING_COPY.vi.teacher.fits!.items;
const note = LANDING_COPY.vi.teacher.fits!.note;

describe("AudienceFits", () => {
  it("shows every kind of class it was given", () => {
    renderWithProviders(<AudienceFits lane="teacher" fits={fits} note={note} />, { locale: "vi" });
    for (const fit of fits) {
      expect(screen.getByText(fit.title)).toBeInTheDocument();
    }
  });

  it("shows every point under each card", () => {
    renderWithProviders(<AudienceFits lane="teacher" fits={fits} note={note} />, { locale: "vi" });
    for (const point of fits.flatMap((f) => f.points)) {
      expect(screen.getByText(point)).toBeInTheDocument();
    }
  });

  it("always says that some of the tools are paid", () => {
    // Ba trong bốn ô kể tính năng chỉ có ở gói trả phí. Bỏ câu này đi là quảng
    // cáo tính năng trả phí như thể miễn phí.
    renderWithProviders(<AudienceFits lane="teacher" fits={fits} note={note} />, { locale: "vi" });
    expect(screen.getByText(note)).toBeInTheDocument();
  });

  it("renders whatever list it is handed, not a list baked into the markup", () => {
    const custom: LandingFit[] = [
      { icon: "group", title: "Câu lạc bộ đọc sách", points: ["Một dòng duy nhất."] },
    ];
    renderWithProviders(<AudienceFits lane="student" fits={custom} note="ghi chú" />, {
      locale: "vi",
    });
    expect(screen.getByText("Câu lạc bộ đọc sách")).toBeInTheDocument();
    expect(screen.queryByText(fits[0].title)).not.toBeInTheDocument();
  });

  it("renders nothing but the note when there is no class to list", () => {
    renderWithProviders(<AudienceFits lane="teacher" fits={[]} note="ghi chú" />, {
      locale: "vi",
    });
    expect(screen.getByText("ghi chú")).toBeInTheDocument();
    expect(screen.queryByText(fits[0].title)).not.toBeInTheDocument();
  });
});
