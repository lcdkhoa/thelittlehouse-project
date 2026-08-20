import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { MenuItem } from "@mui/material";
import { renderWithProviders } from "../../../test/render";
import ModernTextField from "./index";

/**
 * `labelPlacement="above"` (the auth split-panel variant). The default must stay
 * byte-for-byte the floating MUI label every other form in the app relies on —
 * these tests exist to keep the opt-in genuinely opt-in.
 */

const inputFor = (name: RegExp | string) => screen.getByLabelText(name);

describe("ModernTextField — labelPlacement", () => {
  it("defaults to MUI's floating label (no caption label of our own)", () => {
    const { container } = renderWithProviders(<ModernTextField label="Email" />);
    expect(inputFor("Email")).toBeInTheDocument();
    // MUI's floating label is a <label> inside the form control, notched by the
    // fieldset legend; the "above" variant has no legend text.
    expect(container.querySelector("legend")?.textContent).toContain("Email");
  });

  it("above: ties the caption label to the input, so getByLabelText still finds it", () => {
    renderWithProviders(<ModernTextField label="Email" labelPlacement="above" />);
    const input = inputFor("Email");
    const label = document.querySelector("label");
    expect(label).toHaveAttribute("for", input.getAttribute("id"));
  });

  it("above: renders exactly ONE label — a leftover notched label would double it", () => {
    renderWithProviders(<ModernTextField label="Email" labelPlacement="above" />);
    expect(document.querySelectorAll("label")).toHaveLength(1);
  });

  it("above: honors a caller-supplied id instead of inventing one", () => {
    renderWithProviders(<ModernTextField id="my-email" label="Email" labelPlacement="above" />);
    expect(inputFor("Email")).toHaveAttribute("id", "my-email");
    expect(document.querySelector("label")).toHaveAttribute("for", "my-email");
  });

  it("above: still passes helperText through and wires aria-describedby", () => {
    renderWithProviders(
      <ModernTextField id="pw" label="Password" labelPlacement="above" helperText="At least 8" />,
    );
    expect(screen.getByText("At least 8")).toBeInTheDocument();
    expect(inputFor("Password").getAttribute("aria-describedby")).toBeTruthy();
  });

  it("above: password kind keeps its show/hide toggle", () => {
    renderWithProviders(
      <ModernTextField label="Password" kind="password" labelPlacement="above" />,
    );
    expect(inputFor("Password")).toHaveAttribute("type", "password");
    expect(screen.getAllByRole("button").length).toBeGreaterThan(0);
  });

  it("above: marks required fields (the caption owns the asterisk now)", () => {
    renderWithProviders(<ModernTextField label="Email" labelPlacement="above" required />);
    expect(document.querySelector("label")?.textContent).toContain("*");
    expect(inputFor(/Email/)).toBeRequired();
  });

  it("above with no label falls straight through — nothing to hoist", () => {
    renderWithProviders(<ModernTextField labelPlacement="above" placeholder="Search" />);
    expect(document.querySelectorAll("label")).toHaveLength(0);
    expect(screen.getByPlaceholderText("Search")).toBeInTheDocument();
  });
});

/**
 * Đ-7: nhãn tĩnh nhận thêm tooltip (`hint`, thay prop cùng tên của FieldLabel đã
 * xoá) và hai biến thể hình. Các test liên kết nhãn / id / helperText / required
 * đã có ở describe trên — CỐ Ý không viết lại.
 */
describe("ModernTextField — hint & labelVariant (Đ-7)", () => {
  it("hint dựng một tooltip cạnh nhãn mà KHÔNG phá liên kết nhãn↔ô", () => {
    renderWithProviders(
      <ModernTextField label="Slug" labelPlacement="above" hint="Chỉ chữ thường và gạch nối" />,
    );
    expect(screen.getByRole("button", { name: "More information about Slug" })).toBeInTheDocument();
    // Ô vẫn tìm được bằng nhãn — thêm tooltip không cắt htmlFor.
    expect(inputFor("Slug")).toBeInstanceOf(HTMLInputElement);
  });

  it("tooltip KHÔNG mang trùng tên của trường — hai element cùng tên làm AT nhập nhằng", () => {
    renderWithProviders(<ModernTextField label="Slug" labelPlacement="above" hint="x" />);
    // Đúng MỘT element trả lời tên "Slug", và nó phải là cái ô.
    const named = screen.getAllByLabelText("Slug");
    expect(named).toHaveLength(1);
    expect(named[0]).toBeInstanceOf(HTMLInputElement);
  });

  it("không có hint thì không dựng nút tooltip nào", () => {
    renderWithProviders(<ModernTextField label="Slug" labelPlacement="above" />);
    expect(screen.queryByRole("button", { name: /more information/i })).not.toBeInTheDocument();
  });

  it("hint bị bỏ qua ở chế độ floating — không có nhãn tĩnh để đứng cạnh", () => {
    renderWithProviders(<ModernTextField label="Slug" hint="đừng hiện" />);
    expect(screen.queryByRole("button", { name: /more information/i })).not.toBeInTheDocument();
  });

  it('labelVariant mặc định là "field": subtitle2 14px/600, text.primary', () => {
    renderWithProviders(<ModernTextField label="Tiêu đề" labelPlacement="above" />);
    const cs = getComputedStyle(screen.getByText("Tiêu đề"));
    expect(cs.fontSize).toBe("0.875rem");
    expect(cs.fontWeight).toBe("600");
  });

  it('labelVariant="compact" giữ đúng look 13px/500 của bề mặt auth (D-328)', () => {
    renderWithProviders(
      <ModernTextField label="Email" labelPlacement="above" labelVariant="compact" />,
    );
    const cs = getComputedStyle(screen.getByText("Email"));
    expect(cs.fontSize).toBe("0.8125rem");
    expect(cs.fontWeight).toBe("500");
  });

  it("hint và labelVariant KHÔNG rơi xuống thẻ input (React sẽ cảnh báo unknown prop)", () => {
    renderWithProviders(
      <ModernTextField label="Slug" labelPlacement="above" hint="x" labelVariant="field" />,
    );
    const input = inputFor("Slug");
    expect(input).not.toHaveAttribute("hint");
    expect(input).not.toHaveAttribute("labelVariant");
    expect(input).not.toHaveAttribute("labelvariant");
  });
});

/**
 * Đ-7 — BUG: `aria-label` / `aria-labelledby` truyền vào ModernTextField rơi vào
 * `<div>` gốc của MUI TextField (mọi prop DOM lạ đi lên root FormControl), KHÔNG
 * vào `<input>`. Nên nó im lặng KHÔNG đặt tên cho ô. MUI 9 muốn
 * `slotProps.htmlInput`. Bắt buộc phải sửa ở component: 24 ô của Pha 3 chỉ có
 * nhãn ẩn, và làm tay từng chỗ thì vừa lặp vừa dễ sai.
 */
describe("ModernTextField — aria-label phải tới <input>, không phải div gốc (Đ-7)", () => {
  it("aria-label đặt tên cho chính ô nhập", () => {
    renderWithProviders(<ModernTextField aria-label="Search by name" />);
    expect(screen.getByLabelText("Search by name")).toBeInstanceOf(HTMLInputElement);
  });

  it('hoạt động với kind="search" (nhánh có adornment riêng)', () => {
    renderWithProviders(<ModernTextField kind="search" aria-label="Tìm theo tên" />);
    expect(screen.getByLabelText("Tìm theo tên")).toBeInstanceOf(HTMLInputElement);
  });

  it('hoạt động với kind="textarea"', () => {
    renderWithProviders(<ModernTextField kind="textarea" aria-label="Ghi chú" />);
    expect(screen.getByLabelText("Ghi chú")).toBeInstanceOf(HTMLTextAreaElement);
  });

  it("aria-labelledby cũng tới <input>", () => {
    renderWithProviders(
      <>
        <span id="ext-label">Nhãn ngoài</span>
        <ModernTextField aria-labelledby="ext-label" />
      </>,
    );
    expect(screen.getByLabelText("Nhãn ngoài")).toBeInstanceOf(HTMLInputElement);
  });

  it("caller vẫn đè được qua slotProps.htmlInput", () => {
    renderWithProviders(
      <ModernTextField aria-label="thua" slotProps={{ htmlInput: { "aria-label": "thắng" } }} />,
    );
    expect(screen.getByLabelText("thắng")).toBeInstanceOf(HTMLInputElement);
  });
});

/**
 * Đ-7 — BUG thứ hai của `labelPlacement="above"`: với `select`, MUI dựng combobox
 * là `<div role="combobox" id=...>`, nên `<label htmlFor>` lại trỏ vào một div —
 * đúng cùng lớp bug với ModernField. Đo được: getByLabelText NÉM lỗi
 * "non-labellable". Cách nối duy nhất chạy được (đã dò cả hai): `slotProps.select
 * .labelId` → nó đặt aria-labelledby. `slotProps.select["aria-labelledby"]` KHÔNG
 * có tác dụng (ra null).
 */
describe('ModernTextField — select + labelPlacement="above" (Đ-7)', () => {
  const withSelect = (extra: Record<string, unknown> = {}) => (
    <ModernTextField select label="Loại câu hỏi" labelPlacement="above" value="A" {...extra}>
      <MenuItem value="A">A</MenuItem>
      <MenuItem value="B">B</MenuItem>
    </ModernTextField>
  );

  it("combobox có tên khả truy cập lấy từ nhãn", () => {
    renderWithProviders(withSelect());
    expect(screen.getByRole("combobox", { name: "Loại câu hỏi" })).toBeInTheDocument();
  });

  it("KHÔNG dựng <label htmlFor> trỏ vào div — chính nó làm getByLabelText ném lỗi", () => {
    renderWithProviders(withSelect());
    const lab = document.querySelector("label");
    expect(lab?.getAttribute("for") ?? null).toBeNull();
  });

  it("select có id của caller thì nhãn vẫn nối đúng", () => {
    renderWithProviders(withSelect({ id: "bank-type" }));
    expect(screen.getByRole("combobox", { name: "Loại câu hỏi" })).toHaveAttribute(
      "id",
      "bank-type",
    );
  });

  it("input thường (không select) vẫn dùng <label htmlFor> như trước", () => {
    renderWithProviders(<ModernTextField label="Tiêu đề" labelPlacement="above" />);
    const input = screen.getByLabelText("Tiêu đề");
    expect(input).toBeInstanceOf(HTMLInputElement);
    expect(document.querySelector("label")).toHaveAttribute("for", input.getAttribute("id"));
  });

  it("slotProps.select của caller vẫn tới DOM, và labelId không bị nó xoá", () => {
    renderWithProviders(withSelect({ slotProps: { select: { "data-x": "1" } } }));
    // Đo được: prop của `slotProps.select` rơi lên ROOT div của Select (không có
    // role), còn `aria-labelledby` nằm trên node role="combobox". Hai node khác
    // nhau — nhắm sai node là test xanh giả.
    expect(document.querySelector('[data-x="1"]')).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Loại câu hỏi" })).toBeInTheDocument();
  });
});

describe("ModernTextField — headerAction", () => {
  it("renders headerAction on the right side of the label when labelPlacement='above'", () => {
    renderWithProviders(
      <ModernTextField
        label="Transcript"
        labelPlacement="above"
        headerAction={<button type="button">Auto generate</button>}
      />,
    );
    expect(screen.getByRole("button", { name: "Auto generate" })).toBeInTheDocument();
    expect(screen.getByLabelText("Transcript")).toBeInTheDocument();
  });

  it("headerAction does not render when labelPlacement is default (floating)", () => {
    renderWithProviders(
      <ModernTextField
        label="Transcript"
        headerAction={<button type="button">Auto generate</button>}
      />,
    );
    expect(screen.queryByRole("button", { name: "Auto generate" })).not.toBeInTheDocument();
  });
});
