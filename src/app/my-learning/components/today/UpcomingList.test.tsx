import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../../test/render";
import UpcomingList from "./UpcomingList";
import type { UpcomingItem } from "@/lib/student-today";

describe("UpcomingList", () => {
  const now = new Date("2026-11-09T08:00:00Z");

  it("hiển thị câu rỗng khi không có việc nào", () => {
    renderWithProviders(<UpcomingList overdue={[]} upcoming={[]} now={now} />, { locale: "vi" });

    expect(
      screen.getByText("Không có hạn nộp hay buổi học nào trong 7 ngày tới."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Xem lịch/i })).toHaveAttribute(
      "href",
      "/my-learning/schedule",
    );
  });

  it("hiển thị nhãn đúng trạng thái và link đúng", () => {
    const overdueItem: UpcomingItem = {
      kind: "DUE",
      at: new Date("2026-11-08T13:00:00Z"),
      courseId: "c1",
      courseSlug: "toan-9",
      courseTitle: "Toán 9",
      className: "Lớp 9A2",
      lessonId: "l1",
      title: "Bài tập 1",
      status: "OVERDUE",
    };

    const notSubmittedItem: UpcomingItem = {
      kind: "DUE",
      at: new Date("2026-11-10T13:00:00Z"),
      courseId: "c1",
      courseSlug: "toan-9",
      courseTitle: "Toán 9",
      className: "Lớp 9A2",
      lessonId: "l2",
      title: "Bài tập 2",
      status: "NOT_SUBMITTED",
    };

    const submittedItem: UpcomingItem = {
      kind: "DUE",
      at: new Date("2026-11-11T13:00:00Z"),
      courseId: "c1",
      courseSlug: "toan-9",
      courseTitle: "Toán 9",
      className: null,
      lessonId: "l3",
      title: "Bài tập 3",
      status: "SUBMITTED",
    };

    const opensItem: UpcomingItem = {
      kind: "OPENS",
      at: new Date("2026-11-12T13:00:00Z"),
      courseId: "c1",
      courseSlug: "toan-9",
      courseTitle: "Toán 9",
      className: null,
      lessonId: "l4",
      title: "Bài kiểm tra 15 phút",
    };

    renderWithProviders(
      <UpcomingList
        overdue={[overdueItem]}
        upcoming={[notSubmittedItem, submittedItem, opensItem]}
        now={now}
      />,
      { locale: "vi" },
    );

    // Links to lessons
    expect(screen.getByRole("link", { name: "Bài tập 1" })).toHaveAttribute(
      "href",
      "/courses/toan-9/learn?lesson=l1",
    );
    expect(screen.getByRole("link", { name: "Bài tập 2" })).toHaveAttribute(
      "href",
      "/courses/toan-9/learn?lesson=l2",
    );

    // Status chips
    expect(screen.getByText("Quá hạn")).toBeInTheDocument();
    expect(screen.getByText("Chưa nộp")).toBeInTheDocument();
    expect(screen.getByText("Đã nộp")).toBeInTheDocument();
    expect(screen.getByText("Sắp mở")).toBeInTheDocument();
  });

  it("LIVE có nút 'Vào buổi học' chỉ khi có liveUrl", () => {
    const liveWithUrl: UpcomingItem = {
      kind: "LIVE",
      at: new Date("2026-11-09T08:15:00Z"),
      courseId: "c1",
      courseSlug: "toan-9",
      courseTitle: "Toán 9",
      className: "Lớp 9A2",
      lessonId: null,
      title: "Buổi live có URL",
      liveUrl: "https://meet.google.com/abc-xyz",
    };

    const liveWithoutUrl: UpcomingItem = {
      kind: "LIVE",
      at: new Date("2026-11-14T08:15:00Z"),
      courseId: "c1",
      courseSlug: "toan-9",
      courseTitle: "Toán 9",
      className: "Lớp 9A2",
      lessonId: null,
      title: "Buổi live tương lai",
      liveUrl: null,
    };

    renderWithProviders(
      <UpcomingList overdue={[]} upcoming={[liveWithUrl, liveWithoutUrl]} now={now} />,
      { locale: "vi" },
    );

    const joinBtn = screen.getByRole("link", { name: /Vào buổi học/i });
    expect(joinBtn).toBeInTheDocument();
    expect(joinBtn).toHaveAttribute("href", "https://meet.google.com/abc-xyz");

    // Chỉ có 1 nút "Vào buổi học"
    expect(screen.getAllByRole("link", { name: /Vào buổi học/i })).toHaveLength(1);
  });

  it("hiển thị 'và N bài nữa' khi overdueTotal lớn hơn số mục overdue hiển thị", () => {
    const overdueItem: UpcomingItem = {
      kind: "DUE",
      at: new Date("2026-11-08T13:00:00Z"),
      courseId: "c1",
      courseSlug: "toan-9",
      courseTitle: "Toán 9",
      className: "Lớp 9A2",
      lessonId: "l1",
      title: "Bài tập 1",
      status: "OVERDUE",
    };

    renderWithProviders(
      <UpcomingList overdue={[overdueItem]} upcoming={[]} now={now} overdueTotal={5} />,
      { locale: "vi" },
    );

    expect(screen.getByText("và 4 bài nữa")).toBeInTheDocument();
  });
});
