import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "../../../../../test/render";
import TeacherToday from "./TeacherToday";
import type { TeacherToday as TeacherTodayData } from "@/lib/teacher-today";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const FIXED_NOW = new Date("2026-11-03T09:00:00Z"); // 16:00 Vietnam time on Tuesday, Nov 3, 2026

function makeData(overrides: Partial<TeacherTodayData> = {}): TeacherTodayData {
  return {
    hasCourses: true,
    toGrade: {
      total: 3,
      lessons: [
        {
          lessonId: "les-1",
          lessonTitle: "Bài tập luận 1",
          courseId: "course-1",
          courseTitle: "Khoá Toán 10",
          count: 2,
          oldestSubmittedAt: new Date("2026-11-01T10:00:00Z"),
        },
        {
          lessonId: "les-2",
          lessonTitle: "Bài trắc nghiệm mở rộng",
          courseId: "course-1",
          courseTitle: "Khoá Toán 10",
          count: 1,
          oldestSubmittedAt: new Date("2026-11-02T12:00:00Z"),
        },
      ],
      firstTarget: "/teach/classroom/course-1/lessons/les-1",
    },
    returned: 1,
    overdue: 4,
    integrity: 0,
    live: [
      {
        id: "live-1",
        title: "Ôn tập chuyên đề",
        url: "https://meet.google.com/abc-xyz",
        courseTitle: "Khoá Toán 10",
        startsAt: new Date("2026-11-03T11:00:00Z"), // 18:00 VN today
        durationMinutes: 60,
      },
    ],
    ...overrides,
  };
}

describe("TeacherToday Component", () => {
  it("trạng thái rỗng: hasCourses = false hiện CreateCourseButton và thông báo", () => {
    const data = makeData({
      hasCourses: false,
      toGrade: { total: 0, lessons: [], firstTarget: null },
      returned: 0,
      overdue: 0,
      integrity: 0,
      live: [],
    });

    renderWithProviders(<TeacherToday data={data} now={FIXED_NOW} />, { locale: "vi" });

    expect(screen.getByText(/chưa có khoá học nào/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /tạo khoá học/i })).toBeInTheDocument();
    expect(screen.queryByText(/chờ chấm/i)).not.toBeInTheDocument();
  });

  it("N > 0 bài chờ chấm: có tiêu đề N bài, đúng 1 nút chính Chấm N bài trỏ tới firstTarget", () => {
    const data = makeData();
    renderWithProviders(<TeacherToday data={data} now={FIXED_NOW} />, { locale: "vi" });

    expect(screen.getByText(/hôm nay có 3 bài chờ chấm/i)).toBeInTheDocument();

    const gradeButton = screen.getByRole("link", { name: /chấm 3 bài/i });
    expect(gradeButton).toBeInTheDocument();
    expect(gradeButton).toHaveAttribute("href", "/teach/classroom/course-1/lessons/les-1");
  });

  it("N = 0 bài chờ chấm: câu chưa có bài nào và KHÔNG có nút chính", () => {
    const data = makeData({
      toGrade: { total: 0, lessons: [], firstTarget: null },
    });
    renderWithProviders(<TeacherToday data={data} now={FIXED_NOW} />, { locale: "vi" });

    expect(screen.getByText(/chưa có bài nào chờ chấm/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /chấm/i })).not.toBeInTheDocument();
  });

  it("khối Chờ chấm: hiện ≤ 5 dòng và hiện link 'Xem tất cả' khi total > tổng các dòng", () => {
    const data = makeData({
      toGrade: {
        total: 10, // total 10 > sum of displayed (2 + 1 = 3)
        lessons: [
          {
            lessonId: "les-1",
            lessonTitle: "Bài tập 1",
            courseId: "c-1",
            courseTitle: "Khoá 1",
            count: 2,
            oldestSubmittedAt: new Date("2026-11-01T10:00:00Z"),
          },
          {
            lessonId: "les-2",
            lessonTitle: "Bài tập 2",
            courseId: "c-1",
            courseTitle: "Khoá 1",
            count: 1,
            oldestSubmittedAt: new Date("2026-11-02T10:00:00Z"),
          },
        ],
        firstTarget: "/teach/classroom/c-1/lessons/les-1",
      },
    });

    renderWithProviders(<TeacherToday data={data} now={FIXED_NOW} />, { locale: "vi" });

    expect(screen.getByText("Bài tập 1")).toBeInTheDocument();
    expect(screen.getByText("Bài tập 2")).toBeInTheDocument();

    const viewAll = screen.getByRole("link", { name: /xem tất cả/i });
    expect(viewAll).toBeInTheDocument();
    expect(viewAll).toHaveAttribute("href", "/teach/classroom?inbox=toGrade");
  });

  it("khối Chờ chấm: không hiện 'Xem tất cả' khi total bằng tổng các dòng", () => {
    const data = makeData({
      toGrade: {
        total: 3, // total 3 === 2 + 1
        lessons: [
          {
            lessonId: "les-1",
            lessonTitle: "Bài tập 1",
            courseId: "c-1",
            courseTitle: "Khoá 1",
            count: 2,
            oldestSubmittedAt: new Date("2026-11-01T10:00:00Z"),
          },
          {
            lessonId: "les-2",
            lessonTitle: "Bài tập 2",
            courseId: "c-1",
            courseTitle: "Khoá 1",
            count: 1,
            oldestSubmittedAt: new Date("2026-11-02T10:00:00Z"),
          },
        ],
        firstTarget: "/teach/classroom/c-1/lessons/les-1",
      },
    });

    renderWithProviders(<TeacherToday data={data} now={FIXED_NOW} />, { locale: "vi" });
    expect(screen.queryByRole("link", { name: /xem tất cả/i })).not.toBeInTheDocument();
  });

  it("khối Buổi học trực tiếp: link mở tab mới với target='_blank' rel='noopener noreferrer'", () => {
    const data = makeData();
    renderWithProviders(<TeacherToday data={data} now={FIXED_NOW} />, { locale: "vi" });

    const joinBtn = screen.getByRole("link", { name: /vào buổi học/i });
    expect(joinBtn).toBeInTheDocument();
    expect(joinBtn).toHaveAttribute("href", "https://meet.google.com/abc-xyz");
    expect(joinBtn).toHaveAttribute("target", "_blank");
    expect(joinBtn).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("quá hạn và liêm chính: hiện cả số 0 với link tương ứng", () => {
    const data = makeData({ overdue: 0, integrity: 0 });
    renderWithProviders(<TeacherToday data={data} now={FIXED_NOW} />, { locale: "vi" });

    const overdueLink = screen.getByRole("link", { name: /quá hạn/i });
    expect(overdueLink).toHaveAttribute("href", "/teach/classroom?inbox=overdue");
    expect(within(overdueLink).getByText("0")).toBeInTheDocument();

    const integrityLink = screen.getByRole("link", { name: /liêm chính/i });
    expect(integrityLink).toHaveAttribute("href", "/teach/classroom?inbox=integrity");
    expect(within(integrityLink).getByText("0")).toBeInTheDocument();
  });

  it("khối Đã trả: hiện số lượng bài đã trả và link inbox=returned", () => {
    const data = makeData({ returned: 5 });
    renderWithProviders(<TeacherToday data={data} now={FIXED_NOW} />, { locale: "vi" });

    const returnedLink = screen.getByRole("link", { name: /đã trả/i });
    expect(returnedLink).toHaveAttribute("href", "/teach/classroom?inbox=returned");
    expect(within(returnedLink).getByText("5")).toBeInTheDocument();
  });
  it("cấu trúc heading: đúng 1 heading level 1 chứa câu tiêu đề và 4 heading level 2", () => {
    const data = makeData();
    renderWithProviders(<TeacherToday data={data} now={FIXED_NOW} />, { locale: "vi" });

    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent(/hôm nay có 3 bài chờ chấm/i);

    const h2s = screen.getAllByRole("heading", { level: 2 });
    expect(h2s).toHaveLength(4);
    expect(h2s.map((h) => h.textContent)).toEqual([
      "Chờ chấm",
      "Buổi học trực tiếp",
      "Quá hạn và liêm chính",
      "Đã trả, chờ học sinh sửa",
    ]);
  });
});
