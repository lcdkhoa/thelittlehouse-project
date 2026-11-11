import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import Landing from "./index";

vi.mock("@/components/Header/components/UtilityControls", () => ({
  default: () => <div data-testid="utility" />,
}));

const stats = { subjectCount: 31, levelCount: 6, freeStudentCap: 25 };

describe("Landing — teacher lane (D-444)", () => {
  it("renders teacher hero, proof with stats, and gradebook sheet", () => {
    renderWithProviders(<Landing lane="teacher" stats={stats} />, { locale: "vi" });

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Tối thứ Ba/);
    expect(screen.getByText(/Miễn phí cho 25 học sinh/)).toBeInTheDocument();
    expect(screen.getByText(/Có sẵn 31 môn/)).toBeInTheDocument();

    expect(screen.getByRole("figure", { name: "Sổ chấm của lớp 9A2" })).toBeInTheDocument();
    expect(screen.getByText("12/25 ghế đang dùng")).toBeInTheDocument();

    const teacherDoor = screen.getByRole("link", { name: "Tôi là giáo viên" });
    expect(teacherDoor).toHaveAttribute("aria-current", "page");
  });

  it("points primary CTA to signup when guest", () => {
    renderWithProviders(<Landing lane="teacher" viewerRole={null} />, { locale: "vi" });

    const cta = screen.getAllByRole("link", { name: "Mở lớp miễn phí" })[0];
    expect(cta).toHaveAttribute("href", "/signup");
  });
});

describe("Landing — student lane (D-444)", () => {
  it("renders student hero and graded paper sheet with handwriting", () => {
    renderWithProviders(<Landing lane="student" />, { locale: "vi" });

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Mở link/);
    expect(screen.getByRole("figure", { name: "Bài làm đã chấm của Minh Hà" })).toBeInTheDocument();
    expect(screen.getByText("8,5")).toBeInTheDocument();
    expect(screen.getByText("Cách thế gọn. Lần sau thử lại nghiệm nhé.")).toBeInTheDocument();

    const studentDoor = screen.getByRole("link", { name: "Tôi là học sinh" });
    expect(studentDoor).toHaveAttribute("aria-current", "page");
  });

  it("points primary CTA to courses catalog when guest", () => {
    renderWithProviders(<Landing lane="student" viewerRole={null} />, { locale: "vi" });

    const cta = screen.getAllByRole("link", { name: "Tìm khoá học" })[0];
    expect(cta).toHaveAttribute("href", "/courses");
  });
});

describe("Landing — role-aware CTAs (D-444)", () => {
  it("shows 'Vào Bàn giáo viên' for teacher", () => {
    renderWithProviders(<Landing lane="teacher" viewerRole="teacher" />, { locale: "vi" });

    const cta = screen.getAllByRole("link", { name: "Vào Bàn giáo viên" })[0];
    expect(cta).toHaveAttribute("href", "/teach");
  });

  it("shows 'Vào Hôm nay' for student", () => {
    renderWithProviders(<Landing lane="student" viewerRole="student" />, { locale: "vi" });

    const cta = screen.getAllByRole("link", { name: "Vào Hôm nay" })[0];
    expect(cta).toHaveAttribute("href", "/my-learning");
  });

  it("shows 'Vào trang quản trị' for admin", () => {
    renderWithProviders(<Landing lane="teacher" viewerRole="admin" />, { locale: "vi" });

    const cta = screen.getAllByRole("link", { name: "Vào trang quản trị" })[0];
    expect(cta).toHaveAttribute("href", "/admin");
  });
});
