import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "@/../test/render";
import type { UpcomingItem } from "@/lib/student-today";
import ScheduleList from "./ScheduleList";

describe("ScheduleList", () => {
  const now = new Date("2026-11-10T05:00:00Z"); // 12:00 trưa VN (UTC+7) ngày 10/11/2026

  it("hiện thông báo rỗng khi không có mục quá hạn và không có lịch sắp tới", () => {
    renderWithProviders(<ScheduleList overdue={[]} upcoming={[]} now={now} />, { locale: "vi" });
    expect(screen.getByText("14 ngày tới chưa có hạn nộp hay buổi học nào.")).toBeInTheDocument();
  });

  it("hiện nhóm 'Quá hạn' ở đầu trang khi có bài quá hạn", () => {
    const overdueItem: UpcomingItem = {
      courseId: "c1",
      courseSlug: "toan-9",
      courseTitle: "Toán 9",
      className: "Lớp 9A1",
      lessonId: "l1",
      title: "Bài tập 1",
      kind: "DUE",
      at: new Date("2026-11-09T16:59:00Z"), // 23:59 VN ngày 09/11 (hôm qua)
      status: "OVERDUE",
      liveUrl: null,
    };

    renderWithProviders(<ScheduleList overdue={[overdueItem]} upcoming={[]} now={now} />, {
      locale: "vi",
    });

    const overdueGroup = screen.getByRole("heading", { name: "Quá hạn", level: 3 });
    expect(overdueGroup).toBeInTheDocument();
    expect(screen.getByText("Bài tập 1")).toBeInTheDocument();
    expect(screen.getByText(/Toán 9, Lớp 9A1/)).toBeInTheDocument();
    expect(screen.getAllByText("Quá hạn")).toHaveLength(2);
  });

  it("nhóm các mục theo ngày giờ VN: 'Hôm nay', 'Ngày mai', và ngày cụ thể 'Thứ Năm, 12 tháng 11'", () => {
    const upcoming: UpcomingItem[] = [
      // 1. Tối nay 20:00 VN (13:00 UTC 10/11)
      {
        courseId: "c1",
        courseSlug: "toan-9",
        courseTitle: "Toán 9",
        className: null,
        lessonId: "l1",
        title: "Bài tập 2",
        kind: "DUE",
        at: new Date("2026-11-10T13:00:00Z"),
        status: "NOT_SUBMITTED",
        liveUrl: null,
      },
      // 2. Chiều mai 15:00 VN (08:00 UTC 11/11)
      {
        courseId: "c2",
        courseSlug: "van-9",
        courseTitle: "Ngữ Văn 9",
        className: null,
        lessonId: "l2",
        title: "Bài đọc mới",
        kind: "OPENS",
        at: new Date("2026-11-11T08:00:00Z"),
        status: "NOT_SUBMITTED",
        liveUrl: null,
      },
      // 3. Ngày kia: Thứ Năm 12/11 lúc 19:30 VN (12:30 UTC 12/11)
      {
        courseId: "c3",
        courseSlug: "anh-9",
        courseTitle: "Tiếng Anh 9",
        className: "Lớp chuyên",
        lessonId: null,
        title: "Buổi học trực tuyến",
        kind: "LIVE",
        at: new Date("2026-11-12T12:30:00Z"),
        status: "NOT_SUBMITTED",
        liveUrl: "https://meet.google.com/abc-xyz",
      },
    ];

    renderWithProviders(<ScheduleList overdue={[]} upcoming={upcoming} now={now} />, {
      locale: "vi",
    });

    // Các tiêu đề nhóm ngày
    expect(screen.getByRole("heading", { name: "Hôm nay", level: 3 })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Ngày mai", level: 3 })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Thứ Năm, 12 tháng 11", level: 3 }),
    ).toBeInTheDocument();

    // Nội dung trong từng nhóm
    expect(screen.getByText("Bài tập 2")).toBeInTheDocument();
    expect(screen.getByText("Bài đọc mới")).toBeInTheDocument();
    expect(screen.getByText("Buổi học trực tuyến")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vào buổi học" })).toHaveAttribute(
      "href",
      "https://meet.google.com/abc-xyz",
    );
  });

  it("chia ranh giới đúng theo múi giờ VN (mốc 23:30 UTC = 06:30 sáng hôm sau ở VN)", () => {
    // now = 23:30 UTC ngày 10/11 ⇒ đã là 06:30 sáng 11/11 ở VN!
    const morningVN = new Date("2026-11-10T23:30:00Z");

    const upcoming: UpcomingItem[] = [
      // 10:00 trưa VN ngày 11/11 (03:00 UTC 11/11) ⇒ đối với now thì đây là "Hôm nay"!
      {
        courseId: "c1",
        courseSlug: "toan-9",
        courseTitle: "Toán 9",
        className: null,
        lessonId: "l1",
        title: "Bài tập sáng",
        kind: "DUE",
        at: new Date("2026-11-11T03:00:00Z"),
        status: "NOT_SUBMITTED",
        liveUrl: null,
      },
    ];

    renderWithProviders(<ScheduleList overdue={[]} upcoming={upcoming} now={morningVN} />, {
      locale: "vi",
    });

    expect(screen.getByRole("heading", { name: "Hôm nay", level: 3 })).toBeInTheDocument();
    expect(screen.getByText("Bài tập sáng")).toBeInTheDocument();
  });

  it("hiển thị 'và N bài nữa' khi overdueTotal lớn hơn số mục overdue hiển thị", () => {
    const overdueItem: UpcomingItem = {
      courseId: "c1",
      courseSlug: "toan-9",
      courseTitle: "Toán 9",
      className: "Lớp 9A1",
      lessonId: "l1",
      title: "Bài tập 1",
      kind: "DUE",
      at: new Date("2026-11-09T16:59:00Z"),
      status: "OVERDUE",
      liveUrl: null,
    };

    renderWithProviders(
      <ScheduleList overdue={[overdueItem]} upcoming={[]} now={now} overdueTotal={5} />,
      { locale: "vi" },
    );

    expect(screen.getByText("và 4 bài nữa")).toBeInTheDocument();
  });
});

describe("ScheduleList — unsafe live URL không render link (D-457 H4)", () => {
  const now = new Date("2026-11-10T05:00:00Z");
  const liveItem = (liveUrl: string): UpcomingItem => ({
    courseId: "c1",
    courseSlug: "anh-9",
    courseTitle: "Tiếng Anh 9",
    className: "Lớp chuyên",
    lessonId: null,
    title: "Buổi học trực tuyến",
    kind: "LIVE",
    at: new Date("2026-11-12T12:30:00Z"),
    status: "NOT_SUBMITTED",
    liveUrl,
  });

  it("liveUrl javascript: ⇒ nút 'Vào buổi học' là button disabled, không href/target", () => {
    renderWithProviders(
      <ScheduleList overdue={[]} upcoming={[liveItem("javascript:alert(1)")]} now={now} />,
      { locale: "vi" },
    );
    const join = screen.getByRole("button", { name: "Vào buổi học" });
    expect(join).toBeDisabled();
    expect(join).not.toHaveAttribute("href");
    expect(join).not.toHaveAttribute("target");
    expect(screen.getByText("Vào buổi học")).toBeVisible();
  });

  it("liveUrl https ⇒ link mở tab mới, rel noopener", () => {
    renderWithProviders(
      <ScheduleList overdue={[]} upcoming={[liveItem("https://meet.example/x")]} now={now} />,
      { locale: "vi" },
    );
    const join = screen.getByRole("link", { name: "Vào buổi học" });
    expect(join).toHaveAttribute("href", "https://meet.example/x");
    expect(join).toHaveAttribute("target", "_blank");
    expect(join.getAttribute("rel")).toContain("noopener");
    expect(join).not.toBeDisabled();
  });
});
