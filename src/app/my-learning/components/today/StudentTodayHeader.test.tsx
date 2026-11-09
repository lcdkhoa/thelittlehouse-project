import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../../test/render";
import StudentTodayHeader from "./StudentTodayHeader";

describe("StudentTodayHeader", () => {
  const now = new Date("2026-11-09T08:00:00Z");

  it("hiển thị lời chào với tên gọi và câu khi có 2 bài đến hạn hôm nay (vi)", () => {
    renderWithProviders(
      <StudentTodayHeader userName="Nguyễn Minh Hà" dueTodayCount={2} now={now} />,
      { locale: "vi" },
    );

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Chào Hà,");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "hôm nay còn 2 bài trước hạn.",
    );
  });

  it("hiển thị câu chưa có hạn nộp nào khi dueTodayCount = 0 (vi)", () => {
    renderWithProviders(<StudentTodayHeader userName="Minh Hà" dueTodayCount={0} now={now} />, {
      locale: "vi",
    });

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Chào Hà,");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "hôm nay chưa có hạn nộp nào.",
    );
  });

  it("hiển thị lời chào tiếng Anh đúng ngữ cảnh (en)", () => {
    renderWithProviders(<StudentTodayHeader userName="Alice Smith" dueTodayCount={1} now={now} />, {
      locale: "en",
    });

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Hi Smith,");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "1 assignment(s) due today.",
    );
  });
});
