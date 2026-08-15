import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import LegalDocumentView from "./LegalDocumentView";
import { LEGAL_COPY, type LegalDocument } from "./content";

/** Khung hiển thị văn bản pháp lý (D-388). */

const doc: LegalDocument = {
  title: "Điều khoản thử",
  intro: "Câu dẫn.",
  effectiveLabel: "Hiệu lực từ",
  closing: "Câu kết.",
  sections: [
    { number: 1, heading: "Điều một", paragraphs: ["Đoạn một."] },
    {
      number: 2,
      heading: "Điều hai",
      paragraphs: ["Đoạn hai."],
      bullets: ["Gạch đầu dòng A", "Gạch đầu dòng B"],
    },
  ],
};

function render(props: Partial<React.ComponentProps<typeof LegalDocumentView>> = {}) {
  return renderWithProviders(
    <LegalDocumentView
      doc={doc}
      effectiveDate="15 tháng 8, 2026"
      homeLabel="Trang chủ"
      {...props}
    />,
    { locale: "vi" },
  );
}

describe("LegalDocumentView", () => {
  it("prints the title, the intro and the effective date", () => {
    render();
    expect(screen.getByRole("heading", { level: 1, name: "Điều khoản thử" })).toBeInTheDocument();
    expect(screen.getByText("Câu dẫn.")).toBeInTheDocument();
    expect(screen.getByText(/Hiệu lực từ 15 tháng 8, 2026/)).toBeInTheDocument();
  });

  it("numbers every clause so it can be cited", () => {
    // Khi có tranh chấp người ta trỏ vào MỘT điều; số điều phải hiện ra.
    render();
    expect(screen.getByRole("heading", { name: "1. Điều một" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "2. Điều hai" })).toBeInTheDocument();
  });

  it("gives each clause an anchor so a link can point straight at it", () => {
    const { container } = render();
    expect(container.querySelector("#dieu-1")).toBeTruthy();
    expect(container.querySelector("#dieu-2")).toBeTruthy();
  });

  it("renders the bullets of a clause that has them", () => {
    render();
    expect(screen.getByText("Gạch đầu dòng A")).toBeInTheDocument();
    expect(screen.getByText("Gạch đầu dòng B")).toBeInTheDocument();
  });

  it("renders a clause with no bullets without inventing an empty list", () => {
    const { container } = render({
      doc: { ...doc, sections: [{ number: 1, heading: "Chỉ chữ", paragraphs: ["Một đoạn."] }] },
    });
    expect(screen.getByText("Một đoạn.")).toBeInTheDocument();
    // Chỉ còn danh sách các ĐIỀU, không có danh sách gạch đầu dòng lồng bên trong.
    expect(container.querySelectorAll("ul")).toHaveLength(0);
  });

  it("shows the contact address when the brand has one", () => {
    render({ contactEmail: "support@ngoinhanho.com.vn" });
    expect(screen.getByRole("link", { name: "support@ngoinhanho.com.vn" })).toHaveAttribute(
      "href",
      "mailto:support@ngoinhanho.com.vn",
    );
  });

  it("prints no contact block when the brand has no address", () => {
    render({ contactEmail: undefined });
    expect(screen.queryByRole("link", { name: /@/ })).not.toBeInTheDocument();
  });

  it("always ends with the closing note", () => {
    render();
    expect(screen.getByText("Câu kết.")).toBeInTheDocument();
  });

  it("renders the real terms document end to end", () => {
    render({ doc: LEGAL_COPY.vi.terms });
    expect(screen.getByRole("heading", { level: 1, name: "Điều khoản dịch vụ" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /16\./ })).toBeInTheDocument();
  });

  it("renders the real privacy document end to end", () => {
    render({ doc: LEGAL_COPY.en.privacy });
    expect(screen.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeInTheDocument();
  });
});
