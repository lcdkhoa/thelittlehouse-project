import { describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import CourseOutlineRail from "./CourseOutlineRail";
import type { OutlineChapter } from "./outline";

// Bản dịch rút gọn: chỉ các khoá mà cột chương trình dùng tới.
const messages: Record<string, string> = {
  "teach.author.outline": "Curriculum",
  "teach.author.addChapter": "Add chapter",
  "teach.author.addLesson": "Add lesson",
  "teach.author.chapterN": "Chapter {n}",
  "teach.author.lessonCount": "Lessons: {count}",
  "teach.author.noContent": "No content yet",
  "teach.lessonType.video.label": "Video",
  "teach.lessonType.quiz.label": "Quiz",
};

const translate = (key: string, params?: Record<string, string | number>) => {
  const template = messages[key] ?? key;
  if (!params) return template;
  return Object.entries(params).reduce(
    (acc, [name, value]) => acc.replace(`{${name}}`, String(value)),
    template,
  );
};

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: translate, locale: "en" }),
}));

const renderT = (ui: React.ReactElement) =>
  render(<ThemeProvider theme={appTheme}>{ui}</ThemeProvider>);

const chapters: OutlineChapter[] = [
  {
    id: "m1",
    title: "Chương mở đầu",
    number: 1,
    lessonCount: 3,
    groups: [
      {
        id: null,
        title: null,
        lessons: [{ id: "l1", title: "Bài 1", type: "VIDEO", number: 1, hasContent: true }],
      },
      {
        id: "s1",
        title: "Nhóm A",
        lessons: [
          { id: "l2", title: "Bài 2", type: "VIDEO", number: 2, hasContent: true },
          { id: "l3", title: "Bài 3", type: "QUIZ", number: 3, hasContent: false },
        ],
      },
    ],
  },
];

const setup = (currentLessonId = "l1") => {
  const props = {
    courseId: "c1",
    chapters,
    currentLessonId,
    onNavigate: vi.fn(),
  };
  renderT(<CourseOutlineRail {...props} />);
  return props;
};

describe("CourseOutlineRail", () => {
  it("đánh dấu bài đang mở bằng aria-current", () => {
    setup();
    expect(screen.getByText("Bài 1").closest("a")).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("Bài 2").closest("a")).not.toHaveAttribute("aria-current");
  });

  it("điều hướng khi bấm một bài khác", () => {
    const { onNavigate } = setup("l1");
    fireEvent.click(screen.getByText("Bài 2"));
    expect(onNavigate).toHaveBeenCalledWith("/teach/lessons/l2");
  });

  it("chặn điều hướng mặc định của liên kết bài học khi click thường", () => {
    setup();
    const target = screen.getByText("Bài 2");
    const clickEvent = createEvent.click(target);
    fireEvent(target, clickEvent);
    expect(clickEvent.defaultPrevented).toBe(true);
  });

  it("ctrl+click liên kết bài học không chặn điều hướng mặc định và không gọi onNavigate", () => {
    const { onNavigate } = setup();
    const target = screen.getByText("Bài 2");
    const clickEvent = createEvent.click(target, { ctrlKey: true });
    fireEvent(target, clickEvent);
    expect(clickEvent.defaultPrevented).toBe(false);
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("tiêu đề Chương trình là thẻ h2", () => {
    setup();
    expect(screen.getByRole("heading", { level: 2, name: "Curriculum" })).toBeInTheDocument();
  });

  it("liên kết thêm bài mang đúng module", () => {
    setup();
    expect(screen.getByRole("link", { name: "Add lesson" })).toHaveAttribute(
      "href",
      "/teach/courses/c1?add=lesson&module=m1",
    );
  });

  it("liên kết thêm chương trỏ tới khoá học", () => {
    setup();
    expect(screen.getByRole("link", { name: "Add chapter" })).toHaveAttribute(
      "href",
      "/teach/courses/c1?add=module",
    );
  });

  it("hiện chip cảnh báo cho bài chưa có nội dung khi không phải bài đang mở", () => {
    setup("l1");
    expect(screen.getAllByText("No content yet")).toHaveLength(1);
  });

  it("không hiện chip cảnh báo cho bài chưa có nội dung khi bài đó đang mở", () => {
    setup("l3");
    expect(screen.queryByText("No content yet")).not.toBeInTheDocument();
  });

  it("bật/tắt danh sách bằng nút gập mở", () => {
    setup();
    const toggle = screen.getByRole("button", { name: "Curriculum" });
    const listId = toggle.getAttribute("aria-controls")!;
    const list = document.getElementById(listId);
    expect(list).toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });

  it("hiện nhãn chương, số bài và tiêu đề nhóm", () => {
    setup();
    expect(screen.getByText("Chapter 1")).toBeInTheDocument();
    expect(screen.getByText("Lessons: 3")).toBeInTheDocument();
    expect(screen.getByText("Nhóm A")).toBeInTheDocument();
  });
});
