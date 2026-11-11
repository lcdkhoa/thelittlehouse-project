import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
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

  it("khách học thử (không token) có link tải đúng, không kèm token và không có icon khoá (D-444)", () => {
    renderWithProviders(
      <AttachmentList
        lessonFiles={[F()]}
        courseFiles={[]}
        isGuest
        shareToken={null}
        loginHref="/login?next=%2Ffoo"
      />,
      { locale: "vi" },
    );
    const link = screen.getByRole("link", { name: /Syllabus/ });
    expect(link).toHaveAttribute("href", "/api/attachments/a1/download");
    // Không có icon khoá, không có tooltip khoá
    expect(screen.queryByText("Đăng nhập để tải tệp này.")).not.toBeInTheDocument();
  });

  it("khách có shareToken có link tải sống mang ?share= và hiện icon tải (D-443 #7)", () => {
    renderWithProviders(
      <AttachmentList lessonFiles={[F()]} courseFiles={[]} isGuest shareToken="valid-token" />,
      { locale: "vi" },
    );
    const link = screen.getByRole("link", { name: /Syllabus/ });
    expect(link).toHaveAttribute("href", "/api/attachments/a1/download?share=valid-token");
  });

  it("học sinh đăng nhập có link tải trực tiếp không mang token (như cũ)", () => {
    renderWithProviders(<AttachmentList lessonFiles={[F()]} courseFiles={[]} isGuest={false} />, {
      locale: "vi",
    });
    const link = screen.getByRole("link", { name: /Syllabus/ });
    expect(link).toHaveAttribute("href", "/api/attachments/a1/download");
  });
});
