import { describe, it, expect, vi, beforeEach } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import CourseActionMenu, { type CourseOpsSummary } from "./CourseActionMenu";

const SUMMARY: CourseOpsSummary = {
  coTeachers: 2,
  announcements: 3,
  certEnabled: true,
  certIssued: 8,
  proctorEnabled: false,
  attachments: 14,
};

const handlers = () => ({
  onOpenInfo: vi.fn(),
  onOpenFiles: vi.fn(),
  onOpenClassroom: vi.fn(),
  onOpenCert: vi.fn(),
  onOpenProctor: vi.fn(),
  onOpenBackup: vi.fn(),
  onOpenEditLog: vi.fn(),
});

const render = (props: Partial<Parameters<typeof CourseActionMenu>[0]> = {}) => {
  const h = handlers();
  renderWithProviders(
    <CourseActionMenu isOwner summary={SUMMARY} pendingChanges={0} {...h} {...props} />,
    { locale: "vi" },
  );
  return h;
};

beforeEach(() => vi.clearAllMocks());

describe("CourseActionMenu", () => {
  it("bảng đóng lúc đầu — không mục nào lộ ra", () => {
    render();
    // Kèm mốc KHÔNG-trôi-theo-lời-văn: chỉ assert vắng mặt một nhãn thì khi nhãn
    // bị sửa câu chữ, test vẫn xanh mà chẳng kiểm gì (đúng cái bẫy làm 10 test
    // đỏ ở commit "chore: localization").
    expect(screen.getByRole("button", { name: /Cài đặt/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.queryByText("Chứng chỉ")).not.toBeInTheDocument();
  });

  it("bấm nút thì mở bảng và hiện đủ 4 mục cho chủ khoá", async () => {
    render();
    await userEvent.click(screen.getByRole("button", { name: /Cài đặt/ }));
    expect(await screen.findByText("Thông báo & giáo viên phụ")).toBeInTheDocument();
    expect(screen.getByText("Chứng chỉ")).toBeInTheDocument();
    expect(screen.getByText("Giám sát bài kiểm tra")).toBeInTheDocument();
    expect(screen.getByText("Sao lưu & Khôi phục")).toBeInTheDocument();
  });

  it("hiện dòng trạng thái lấy từ summary", async () => {
    render();
    await userEvent.click(screen.getByRole("button", { name: /Cài đặt/ }));
    expect(await screen.findByText("2 giáo viên phụ · 3 thông báo")).toBeInTheDocument();
    expect(screen.getByText("Đang bật · 8 chứng chỉ đã cấp")).toBeInTheDocument();
  });

  it("chứng chỉ tắt thì nói 'Đang tắt', không nói số đã cấp", async () => {
    render({ summary: { ...SUMMARY, certEnabled: false } });
    await userEvent.click(screen.getByRole("button", { name: /Cài đặt/ }));
    await screen.findByText("Chứng chỉ");
    expect(screen.queryByText(/chứng chỉ đã cấp/)).not.toBeInTheDocument();
  });

  it("CO-TEACHER: không thấy 3 mục chỉ-chủ-khoá, vẫn thấy Thông báo & giáo viên phụ", async () => {
    render({ isOwner: false });
    await userEvent.click(screen.getByRole("button", { name: /Cài đặt/ }));
    expect(await screen.findByText("Thông báo & giáo viên phụ")).toBeInTheDocument();
    expect(screen.queryByText("Chứng chỉ")).not.toBeInTheDocument();
    expect(screen.queryByText("Giám sát bài kiểm tra")).not.toBeInTheDocument();
    expect(screen.queryByText("Sao lưu & Khôi phục")).not.toBeInTheDocument();
  });

  it("CO-TEACHER: nói rõ vì sao thiếu mục, không im lặng", async () => {
    render({ isOwner: false });
    await userEvent.click(screen.getByRole("button", { name: /Cài đặt/ }));
    expect(await screen.findByText(/chỉ chủ khoá học mới mở được/)).toBeInTheDocument();
  });

  it("summary chưa về thì ô vẫn bấm được, chỉ không có dòng trạng thái", async () => {
    const h = render({ summary: null });
    await userEvent.click(screen.getByRole("button", { name: /Cài đặt/ }));
    await userEvent.click(await screen.findByText("Chứng chỉ"));
    expect(h.onOpenCert).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/trợ giảng ·/)).not.toBeInTheDocument();
  });

  it("chọn một ô thì gọi đúng handler và ĐÓNG bảng lại", async () => {
    const h = render();
    await userEvent.click(screen.getByRole("button", { name: /Cài đặt/ }));
    await userEvent.click(await screen.findByText("Giám sát bài kiểm tra"));
    expect(h.onOpenProctor).toHaveBeenCalledTimes(1);
    expect(h.onOpenCert).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByText("Giám sát bài kiểm tra")).not.toBeInTheDocument(),
    );
  });

  it("Escape đóng bảng", async () => {
    render();
    await userEvent.click(screen.getByRole("button", { name: /Cài đặt/ }));
    await screen.findByText("Chứng chỉ");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("Chứng chỉ")).not.toBeInTheDocument());
  });

  it("nút khai báo trạng thái mở/đóng cho trình đọc màn hình", async () => {
    render();
    const btn = screen.getByRole("button", { name: /Cài đặt/ });
    expect(btn).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(btn);
    await waitFor(() => expect(btn).toHaveAttribute("aria-expanded", "true"));
  });

  it("mở được Cài đặt chung và Tệp, hiện số thay đổi chưa lưu khi pendingChanges > 0", async () => {
    const h = render({ pendingChanges: 2 });
    const trigger = screen.getByRole("button", { name: /Cài đặt/ });
    expect(trigger).toHaveTextContent("2");
    await userEvent.click(trigger);

    expect(await screen.findByText("2 thay đổi chưa lưu")).toBeInTheDocument();
    expect(screen.getByText("14 tệp")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Cài đặt chung"));
    expect(h.onOpenInfo).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: /Cài đặt/ }));
    await userEvent.click(await screen.findByText("Quản lí tệp của khoá học"));
    expect(h.onOpenFiles).toHaveBeenCalledTimes(1);
  });

  it("đồng giáo viên vẫn thấy Cài đặt chung và Quản lí tệp của khoá học", async () => {
    render({ isOwner: false });
    await userEvent.click(screen.getByRole("button", { name: /Cài đặt/ }));
    expect(await screen.findByText("Cài đặt chung")).toBeInTheDocument();
    expect(screen.getByText("Quản lí tệp của khoá học")).toBeInTheDocument();
    expect(screen.queryByText("Chứng chỉ")).not.toBeInTheDocument();
  });

  it("đếm vạch ngăn nhóm khi mở menu: chủ khoá = 2, đồng giáo viên = 1", async () => {
    render({ isOwner: true });
    await userEvent.click(screen.getByRole("button", { name: /Cài đặt/ }));
    await screen.findByText("Chứng chỉ");
    expect(screen.getAllByRole("separator")).toHaveLength(2);
    cleanup();

    render({ isOwner: false });
    await userEvent.click(screen.getByRole("button", { name: /Cài đặt/ }));
    await screen.findByText("Cài đặt chung");
    expect(screen.getAllByRole("separator")).toHaveLength(1);
  });

  it("hiện mục Lịch sử chỉnh sửa cho chủ khoá và ẩn với đồng giáo viên", async () => {
    const h = render({ isOwner: true });
    await userEvent.click(screen.getByRole("button", { name: /Cài đặt/ }));
    const item = await screen.findByText("Lịch sử chỉnh sửa");
    await userEvent.click(item);
    expect(h.onOpenEditLog).toHaveBeenCalledTimes(1);
    cleanup();

    render({ isOwner: false });
    await userEvent.click(screen.getByRole("button", { name: /Cài đặt/ }));
    await screen.findByText("Cài đặt chung");
    expect(screen.queryByText("Lịch sử chỉnh sửa")).not.toBeInTheDocument();
  });
});
