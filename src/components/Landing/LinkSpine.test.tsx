import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import type { HeroRailData } from "./HeroChapterRail";
import { LANDING_COPY } from "./content";
import LinkSpine from "./LinkSpine";

/** Dải chữ ký "một đường link, hai phía" (D-387). */

const rail: HeroRailData = {
  courseSlug: "hoa-hoc-10",
  courseTitle: "Hoá học 10",
  moduleTitle: "Bảng tuần hoàn",
  moduleIndex: 3,
  lessonCount: 7,
  lessons: [
    { id: "l1", title: "Cấu tạo nguyên tử", type: "VIDEO", durationMinutes: 8 },
    { id: "l2", title: "Bảng tuần hoàn hiện đại", type: "READING", durationMinutes: 5 },
    { id: "l3", title: "Kiểm tra nhanh", type: "QUIZ", durationMinutes: null },
  ],
};

function render(lane: "teacher" | "student", heroRail: HeroRailData | null = rail) {
  return renderWithProviders(<LinkSpine lane={lane} copy={LANDING_COPY.vi} heroRail={heroRail} />, {
    locale: "vi",
  });
}

describe("LinkSpine", () => {
  it("always shows BOTH sides, whichever lane the visitor picked", () => {
    // Cả ý của dải này: người xem luôn thấy phía bên kia. Ẩn một phía đi là hỏng
    // đúng thứ nó muốn nói.
    render("teacher");
    expect(screen.getByText("Phía thầy cô")).toBeInTheDocument();
    expect(screen.getByText("Phía học sinh")).toBeInTheDocument();
  });

  it("shows both sides in the student lane too", () => {
    render("student");
    expect(screen.getByText("Phía thầy cô")).toBeInTheDocument();
    expect(screen.getByText("Phía học sinh")).toBeInTheDocument();
  });

  it("prints the real course link, not an invented slug", () => {
    render("teacher");
    expect(screen.getByText("/courses/hoa-hoc-10")).toBeInTheDocument();
  });

  it("falls back to a link that still opens when the catalog is empty", () => {
    render("teacher", null);
    expect(screen.getByText("/courses")).toBeInTheDocument();
  });

  it("keeps the whole path readable on hover when the slug is too long to fit", () => {
    // Slug thật dài hơn cột (đo trên máy: `cong-dan-toan-cau-thich-ung-bien-doi
    // -khi-hau`). Chip cắt bằng ellipsis, nên đường đầy đủ phải còn ở `title`.
    const long = "cong-dan-toan-cau-thich-ung-bien-doi-khi-hau";
    render("teacher", { ...rail, courseSlug: long });
    expect(screen.getByText(`/courses/${long}`)).toHaveAttribute("title", `/courses/${long}`);
  });

  it("shows real lessons on the student side", () => {
    render("student");
    expect(screen.getByText("Cấu tạo nguyên tử")).toBeInTheDocument();
    expect(screen.getByText("Bảng tuần hoàn hiện đại")).toBeInTheDocument();
  });

  it("keeps the student side to two lessons so the two sides stay the same height", () => {
    render("student");
    expect(screen.queryByText("Kiểm tra nhanh")).not.toBeInTheDocument();
  });

  it("still renders the student side when there is no course to quote", () => {
    render("student", null);
    expect(screen.getByText("Phía học sinh")).toBeInTheDocument();
    expect(screen.queryByText("Cấu tạo nguyên tử")).not.toBeInTheDocument();
  });

  it("names what the teacher does, without quoting a real class roster", () => {
    // Roster thật chứa tên và điểm học sinh — không bao giờ được lên trang công
    // khai. Phía thầy cô chỉ in NHÃN HÀNH ĐỘNG.
    render("teacher");
    for (const action of LANDING_COPY.vi.shared.spineTeacherActions) {
      expect(screen.getByText(action)).toBeInTheDocument();
    }
  });

  it("states the three money facts that make the model true", () => {
    render("teacher");
    for (const truth of LANDING_COPY.vi.shared.spineTruths) {
      expect(screen.getByText(truth.title)).toBeInTheDocument();
    }
  });
});
