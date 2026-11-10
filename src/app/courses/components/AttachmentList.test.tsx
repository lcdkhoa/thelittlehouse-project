import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import AttachmentList from "./AttachmentList";

const F = (over = {}) => ({
  id: "a1",
  name: "Syllabus",
  fileName: "syllabus.pdf",
  mime: "application/pdf",
  sizeBytes: 2048,
  ...over,
});

describe("AttachmentList", () => {
  it("hiện cả hai nhóm khi có tệp bài và tệp khoá", () => {
    renderWithProviders(
      <AttachmentList lessonFiles={[F()]} courseFiles={[F({ id: "a2", name: "Nội quy" })]} />,
      { locale: "vi" },
    );
    expect(screen.getByText("Tệp của bài này")).toBeInTheDocument();
    expect(screen.getByText("Tệp của khoá học")).toBeInTheDocument();
    expect(screen.getByText("Syllabus")).toBeInTheDocument();
    expect(screen.getByText("Nội quy")).toBeInTheDocument();
  });

  it("ẩn hẳn tiêu đề nhóm khoá học khi khoá không có tệp nào", () => {
    renderWithProviders(<AttachmentList lessonFiles={[F()]} courseFiles={[]} />, {
      locale: "vi",
    });
    expect(screen.queryByText("Tệp của khoá học")).not.toBeInTheDocument();
  });

  it("hiện thông báo rỗng khi cả hai nhóm đều trống", () => {
    renderWithProviders(<AttachmentList lessonFiles={[]} courseFiles={[]} />, { locale: "vi" });
    expect(screen.getByText("Bài này chưa có tệp nào.")).toBeInTheDocument();
  });

  it("mỗi tệp trỏ tới route download theo id, không trỏ trực tiếp R2", () => {
    renderWithProviders(<AttachmentList lessonFiles={[F()]} courseFiles={[]} />, {
      locale: "vi",
    });
    const link = screen.getByRole("link", { name: /Syllabus/ });
    expect(link).toHaveAttribute("href", "/api/attachments/a1/download");
  });

  it("hiện dung lượng ở đơn vị đọc được", () => {
    renderWithProviders(
      <AttachmentList lessonFiles={[F({ sizeBytes: 3 * 1024 * 1024 })]} courseFiles={[]} />,
      { locale: "vi" },
    );
    expect(screen.getByText(/3 MB/)).toBeInTheDocument();
  });

  it("hiện nhãn loại tệp cạnh mỗi dòng", () => {
    renderWithProviders(<AttachmentList lessonFiles={[F()]} courseFiles={[]} />, {
      locale: "vi",
    });
    expect(screen.getByText("PDF")).toBeInTheDocument();
  });

  it("chương đang khoá thì nói rõ vì sao, không hiện danh sách rỗng", () => {
    renderWithProviders(<AttachmentList lessonFiles={[]} courseFiles={[]} locked />, {
      locale: "vi",
    });
    expect(screen.getByText(/khi chương được mở theo lịch/)).toBeInTheDocument();
    expect(screen.queryByText("Bài này chưa có tệp nào.")).not.toBeInTheDocument();
  });

  it("khách (share-link) thấy TÊN tệp nhưng nút tải trỏ sang đăng nhập (M5)", () => {
    renderWithProviders(
      <AttachmentList
        lessonFiles={[F()]}
        courseFiles={[]}
        isGuest
        loginHref="/login?next=%2Ffoo"
      />,
      { locale: "vi" },
    );
    // Tên tệp vẫn hiện (Tooltip của MUI đặt aria-label = lời nhắc đăng nhập
    // lên chính link, nên tên truy cập không còn là "Syllabus" — kiểm nội
    // dung nhìn thấy riêng, và link bằng role không kèm tên).
    expect(screen.getByText("Syllabus")).toBeInTheDocument();
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/login?next=%2Ffoo");
  });

  it("hover vào nút tải khoá của khách hiện lời nhắc đăng nhập (M5)", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AttachmentList lessonFiles={[F()]} courseFiles={[]} isGuest loginHref="/login" />,
      { locale: "vi" },
    );
    await user.hover(screen.getByRole("link"));
    expect(await screen.findByText("Đăng nhập để tải tệp này.")).toBeInTheDocument();
  });

  it("khách có shareToken có link tải sống mang ?share= và hiện icon tải (D-443 #7)", () => {
    renderWithProviders(
      <AttachmentList lessonFiles={[F()]} courseFiles={[]} isGuest shareToken="valid-token" />,
      { locale: "vi" },
    );
    const link = screen.getByRole("link", { name: /Syllabus/ });
    expect(link).toHaveAttribute("href", "/api/attachments/a1/download?share=valid-token");
  });
});
