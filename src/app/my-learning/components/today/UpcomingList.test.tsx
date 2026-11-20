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

  const makeOverdue = (id: string, index: number): UpcomingItem => ({
    kind: "DUE",
    at: new Date("2026-11-08T13:00:00Z"),
    courseId: "c1",
    courseSlug: "toan-9",
    courseTitle: "Toán 9",
    className: "Lớp 9A2",
    lessonId: id,
    title: `Bài tập ${index}`,
    status: "OVERDUE",
  });

  it("(D-1 a) 8 quá hạn, overdue có 8 phần tử, overdueTotal=8 ⇒ hiển thị 'và 3 bài nữa'", () => {
    const overdue = Array.from({ length: 8 }, (_, i) => makeOverdue(`l-${i}`, i + 1));
    renderWithProviders(
      <UpcomingList overdue={overdue} upcoming={[]} now={now} overdueTotal={8} />,
      { locale: "vi" },
    );
    expect(screen.getByText("và 3 bài nữa")).toBeInTheDocument();
  });

  it("(D-1 b) 25 quá hạn, overdue có 20 phần tử (server cắt 20), overdueTotal=25 ⇒ hiển thị 'và 20 bài nữa'", () => {
    const overdue = Array.from({ length: 20 }, (_, i) => makeOverdue(`l-${i}`, i + 1));
    renderWithProviders(
      <UpcomingList overdue={overdue} upcoming={[]} now={now} overdueTotal={25} />,
      { locale: "vi" },
    );
    expect(screen.getByText("và 20 bài nữa")).toBeInTheDocument();
  });

  it("(D-1 c) 3 quá hạn, overdue có 3 phần tử, overdueTotal=3 ⇒ không có dòng 'và N bài nữa'", () => {
    const overdue = Array.from({ length: 3 }, (_, i) => makeOverdue(`l-${i}`, i + 1));
    renderWithProviders(
      <UpcomingList overdue={overdue} upcoming={[]} now={now} overdueTotal={3} />,
      { locale: "vi" },
    );
    expect(screen.queryByText(/và \d+ bài nữa/)).not.toBeInTheDocument();
  });
});

describe("UpcomingList — unsafe live URL không render link (D-457 H4)", () => {
  const now = new Date("2026-11-09T08:00:00Z");
  const liveItem = (liveUrl: string): UpcomingItem => ({
    kind: "LIVE",
    at: new Date("2026-11-09T08:15:00Z"),
    courseId: "c1",
    courseSlug: "toan-9",
    courseTitle: "Toán 9",
    className: "Lớp 9A2",
    lessonId: null,
    title: "Buổi live",
    liveUrl,
  });

  it("liveUrl javascript: ⇒ nút 'Vào buổi học' là button disabled, không href/target", () => {
    renderWithProviders(
      <UpcomingList overdue={[]} upcoming={[liveItem("javascript:alert(1)")]} now={now} />,
      { locale: "vi" },
    );
    const join = screen.getByRole("button", { name: /Vào buổi học/i });
    expect(join).toBeDisabled();
    expect(join).not.toHaveAttribute("href");
    expect(join).not.toHaveAttribute("target");
    expect(screen.getByText("Vào buổi học")).toBeVisible();
  });

  it("liveUrl https ⇒ link mở tab mới, rel noopener", () => {
    renderWithProviders(
      <UpcomingList overdue={[]} upcoming={[liveItem("https://meet.example/x")]} now={now} />,
      { locale: "vi" },
    );
    const join = screen.getByRole("link", { name: /Vào buổi học/i });
    expect(join).toHaveAttribute("href", "https://meet.example/x");
    expect(join).toHaveAttribute("target", "_blank");
    expect(join.getAttribute("rel")).toContain("noopener");
    expect(join).not.toBeDisabled();
  });
});
