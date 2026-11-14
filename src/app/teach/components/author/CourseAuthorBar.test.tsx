import { describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import CourseAuthorBar from "./CourseAuthorBar";

// Bản dịch rút gọn: chỉ các khoá mà thanh soạn khoá học dùng tới.
const messages: Record<string, string> = {
  "teach.author.backToCourses": "Courses",
  "teach.author.courseSettings": "Course settings",
  "teach.author.viewAsStudent": "View as student",
  "teach.author.publishCourse": "Publish course",
  "teach.author.activeClasses": "Active classes: {count}",
  "teach.visibility.public": "Public",
  "teach.visibility.private": "Private",
  "teach.visibility.draft": "Draft",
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

type Props = React.ComponentProps<typeof CourseAuthorBar>;

const setup = (overrides: Partial<Props> = {}) => {
  const props: Props = {
    courseTitle: "Khoá học mẫu",
    visibility: "PUBLIC",
    activeClassCount: 0,
    canPublish: false,
    onNavigate: vi.fn(),
    settings: { href: "/teach/courses/c1" },
    previewHref: "/preview/c1",
    ...overrides,
  };
  renderT(<CourseAuthorBar {...props} />);
  return props;
};

describe("CourseAuthorBar", () => {
  it("hiện tiêu đề khoá học ở thẻ h1", () => {
    setup();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Khoá học mẫu");
  });

  it("gọi onPublish khi bấm nút công khai", () => {
    const onPublish = vi.fn();
    setup({ canPublish: true, onPublish });
    fireEvent.click(screen.getByRole("button", { name: "Publish course" }));
    expect(onPublish).toHaveBeenCalledTimes(1);
  });

  it("không hiện nút công khai khi chưa đủ điều kiện", () => {
    setup();
    expect(screen.queryByRole("button", { name: "Publish course" })).not.toBeInTheDocument();
  });

  it("chỉ hiện nhãn hiển thị khi chưa có lớp đang học", () => {
    setup();
    expect(screen.getByText("Public")).not.toHaveTextContent("Active classes");
  });

  it("hiện số lớp đang học khi có lớp", () => {
    setup({ activeClassCount: 2 });
    expect(screen.getByText("Public, Active classes: 2")).toBeInTheDocument();
  });

  it("quay lại danh sách khoá học và chặn điều hướng mặc định khi click thường", () => {
    const onNavigate = vi.fn();
    setup({ onNavigate });
    const back = screen.getByText("Courses");
    const clickEvent = createEvent.click(back);
    fireEvent(back, clickEvent);
    expect(onNavigate).toHaveBeenCalledWith("/teach/courses");
    expect(clickEvent.defaultPrevented).toBe(true);
  });

  it("ctrl+click không gọi onNavigate và không preventDefault", () => {
    const onNavigate = vi.fn();
    setup({ onNavigate });
    const back = screen.getByText("Courses");
    const clickEvent = createEvent.click(back, { ctrlKey: true });
    fireEvent(back, clickEvent);
    expect(onNavigate).not.toHaveBeenCalled();
    expect(clickEvent.defaultPrevented).toBe(false);
  });

  it("đi tới trang cài đặt khoá khi settings là href", () => {
    const onNavigate = vi.fn();
    setup({ onNavigate });
    fireEvent.click(screen.getByText("Course settings"));
    expect(onNavigate).toHaveBeenCalledWith("/teach/courses/c1");
  });

  it("gọi handler khi settings là onClick", () => {
    const onSettings = vi.fn();
    setup({ settings: { onClick: onSettings } });
    fireEvent.click(screen.getByText("Course settings"));
    expect(onSettings).toHaveBeenCalledTimes(1);
  });

  it("liên kết xem như học sinh mở ở tab mới", () => {
    setup();
    const link = screen.getByRole("link", { name: "View as student" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("href", "/preview/c1");
  });
});
