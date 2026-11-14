import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../../test/render";
import RemarksList from "./RemarksList";
import type { RemarkItem } from "@/lib/student-today";

describe("RemarksList", () => {
  const now = new Date("2026-11-09T08:00:00Z");

  it("hiển thị câu rỗng khi không có lời phê nào", () => {
    renderWithProviders(<RemarksList remarks={[]} now={now} />, { locale: "vi" });

    expect(screen.getByText("Chưa có lời phê mới nào.")).toBeInTheDocument();
  });

  it("hiển thị điểm và lời phê có data-hand, link tới bài và nhãn Cần sửa", () => {
    const remarks: RemarkItem[] = [
      {
        submissionId: "sub-1",
        lessonId: "l1",
        courseSlug: "toan-9",
        lessonTitle: "Bài tập 3: Hệ phương trình",
        grade: 8.5,
        maxPoints: 10,
        feedback: "Cách thế gọn. Lần sau thử lại nghiệm nhé.",
        status: "GRADED",
        gradedAt: new Date("2026-11-08T08:00:00Z"), // hôm qua
        teacherName: "Thầy Hùng",
      },
      {
        submissionId: "sub-2",
        lessonId: "l2",
        courseSlug: "van-9",
        lessonTitle: "Bài viết: Mô tả người thân",
        grade: null,
        maxPoints: 10,
        feedback: "Cần mở bài ấn tượng hơn.",
        status: "RETURNED",
        gradedAt: new Date("2026-11-09T06:00:00Z"), // hôm nay
        teacherName: null,
      },
    ];

    renderWithProviders(<RemarksList remarks={remarks} now={now} />, { locale: "vi" });

    // Link tới bài học
    expect(screen.getByRole("link", { name: "Bài tập 3: Hệ phương trình" })).toHaveAttribute(
      "href",
      "/courses/toan-9/learn?lesson=l1",
    );
    expect(screen.getByRole("link", { name: "Bài viết: Mô tả người thân" })).toHaveAttribute(
      "href",
      "/courses/van-9/learn?lesson=l2",
    );

    // Điểm và lời phê đều mang data-hand
    const grades = screen.getAllByTestId("remark-grade");
    expect(grades[0]).toHaveAttribute("data-hand", "true");
    expect(grades[0]).toHaveTextContent("8,5");

    const feedbacks = screen.getAllByTestId("remark-feedback");
    expect(feedbacks[0]).toHaveAttribute("data-hand", "true");
    expect(feedbacks[0]).toHaveTextContent("Cách thế gọn. Lần sau thử lại nghiệm nhé.");
    expect(feedbacks[1]).toHaveAttribute("data-hand", "true");
    expect(feedbacks[1]).toHaveTextContent("Cần mở bài ấn tượng hơn.");

    // Nhãn Cần sửa
    expect(screen.getByText("Cần sửa")).toBeInTheDocument();

    // Người chấm + thời gian tương đối
    expect(screen.getByText("Giáo viên Thầy Hùng, hôm qua")).toBeInTheDocument();
    expect(screen.getByText("hôm nay")).toBeInTheDocument();
  });
});
