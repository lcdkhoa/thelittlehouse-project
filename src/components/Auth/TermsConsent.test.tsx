import { describe, expect, it, vi } from "vitest";
import { screen, userEvent } from "../../../test/render";
import { renderWithProviders } from "../../../test/render";
import TermsConsent from "./TermsConsent";

/** Ô chấp nhận Điều khoản + Chính sách bảo mật khi đăng ký (D-389). */

function setup(props: Partial<React.ComponentProps<typeof TermsConsent>> = {}) {
  const onChange = vi.fn();
  renderWithProviders(<TermsConsent checked={false} onChange={onChange} {...props} />, {
    locale: "vi",
  });
  return { onChange, box: screen.getByRole("checkbox") };
}

describe("TermsConsent", () => {
  it("starts unticked — consent must be an act, not a default", () => {
    const { box } = setup();
    expect(box).not.toBeChecked();
  });

  it("reports the tick to the form", async () => {
    const { onChange, box } = setup();
    await userEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("links to both documents, each opening in a new tab", () => {
    // Bấm vào điều khoản giữa lúc đang điền form mà rời trang là mất hết dữ liệu.
    setup();
    const terms = screen.getByRole("link", { name: "Điều khoản dịch vụ" });
    const privacy = screen.getByRole("link", { name: "Chính sách bảo mật" });
    expect(terms).toHaveAttribute("href", "/terms");
    expect(privacy).toHaveAttribute("href", "/privacy");
    expect(terms).toHaveAttribute("target", "_blank");
    expect(privacy).toHaveAttribute("rel", "noopener");
  });

  it("does not tick the box when the reader opens a document to read it", async () => {
    // Hai đường dẫn nằm TRONG nhãn của ô tick. Không chặn sự kiện lan lên thì
    // bấm để ĐỌC điều khoản lại vô tình thành ĐỒNG Ý với nó — đúng thứ tệ nhất
    // có thể xảy ra ở một ô chấp nhận.
    const { onChange } = setup();
    await userEvent.click(screen.getByRole("link", { name: "Điều khoản dịch vụ" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("says nothing until the form asks it to", () => {
    setup();
    expect(screen.queryByText(/cần đồng ý/i)).not.toBeInTheDocument();
  });

  it("shows the reason under the box once the form flags it", () => {
    setup({ error: true });
    expect(screen.getByText(/cần đồng ý với Điều khoản/i)).toBeInTheDocument();
  });

  it("ties the message to the box so a screen reader reads it", () => {
    // Thiếu `aria-describedby` thì người dùng trình đọc màn hình chỉ thấy ô bị
    // đánh dấu sai mà không bao giờ nghe được vì sao.
    setup({ error: true });
    const box = screen.getByRole("checkbox");
    const describedBy = box.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy as string)?.textContent).toMatch(/cần đồng ý/i);
    expect(box).toHaveAttribute("aria-invalid", "true");
  });

  it("carries no aria-invalid while nothing is wrong", () => {
    setup();
    expect(screen.getByRole("checkbox")).not.toHaveAttribute("aria-invalid");
  });

  it("goes quiet in the other language too", () => {
    renderWithProviders(<TermsConsent checked={false} onChange={() => {}} error />, {
      locale: "en",
    });
    expect(screen.getByText(/must accept the Terms of service/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Terms of service" })).toHaveAttribute(
      "href",
      "/terms",
    );
  });

  it("can be locked while the form is submitting", () => {
    setup({ disabled: true });
    expect(screen.getByRole("checkbox")).toBeDisabled();
  });
});
