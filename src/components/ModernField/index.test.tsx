import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernField from "./index";

/**
 * ModernField — wrapper for non-input controls (chip groups, toggles, dropzones)
 * so they can show label + required mark + error helper text without teaching
 * those primitives about form errors.
 */

describe("<ModernField />", () => {
  it("renders the label, required mark, and children", () => {
    renderWithProviders(
      <ModernField id="plans" label="Applies to plans" required>
        <button type="button">chip</button>
      </ModernField>,
    );
    expect(screen.getByText(/Applies to plans/)).toBeInTheDocument();
    expect(screen.getByText("*")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "chip" })).toBeInTheDocument();
  });

  it("shows helper text as a hint when there is no error", () => {
    renderWithProviders(
      <ModernField id="plans" label="Plans" helperText="Leave empty for all">
        <span>kids</span>
      </ModernField>,
    );
    expect(screen.getByText("Leave empty for all")).toBeInTheDocument();
  });

  it("marks the helper as an error and wires aria-describedby when id + error are set", () => {
    renderWithProviders(
      <ModernField id="plans" label="Plans" error helperText="Pick at least one plan">
        <span>kids</span>
      </ModernField>,
    );
    const helper = screen.getByText("Pick at least one plan");
    expect(helper).toHaveAttribute("id", "plans-helper-text");
    const group = document.getElementById("plans");
    expect(group).toHaveAttribute("aria-describedby", "plans-helper-text");
    expect(group).toHaveAttribute("aria-invalid", "true");
  });

  it("does not invent aria-describedby when there is no id (matches MUI TextField rule)", () => {
    renderWithProviders(
      <ModernField label="Plans" error helperText="Pick at least one">
        <span>kids</span>
      </ModernField>,
    );
    expect(screen.getByText("Pick at least one")).not.toHaveAttribute("id");
  });
});

/**
 * Đ-7 / D-384 — BUG: cho tới trước đợt này, nhãn của ModernField là
 * `<Typography component="label" htmlFor={id}>` trỏ vào `<Box id={id}
 * role="group">`, tức trỏ vào một `div`. Theo HTML, control được nhãn hoá phải
 * là *labelable element* — `div` không phải — nên nhãn KHÔNG nối. Test cũ ở
 * describe trên chỉ dùng getByText nên không bao giờ đỏ được ở điểm này.
 */
describe("<ModernField /> — nhãn phải nối thật với group (Đ-7)", () => {
  it("group có tên khả truy cập lấy từ nhãn", () => {
    renderWithProviders(
      <ModernField id="submission-types" label="Kiểu bài nộp">
        <button type="button">Tệp</button>
      </ModernField>,
    );
    expect(screen.getByRole("group", { name: "Kiểu bài nộp" })).toBeInTheDocument();
  });

  it("dấu * KHÔNG lọt vào tên của group (nó là trang trí)", () => {
    renderWithProviders(
      <ModernField id="plans" label="Gói" required>
        <button type="button">chip</button>
      </ModernField>,
    );
    expect(screen.getByRole("group", { name: "Gói" })).toBeInTheDocument();
  });

  it("không nhãn ⇒ không phát aria-labelledby (đừng trỏ vào id không tồn tại)", () => {
    renderWithProviders(
      <ModernField id="bare">
        <button type="button">chip</button>
      </ModernField>,
    );
    expect(screen.getByRole("group")).not.toHaveAttribute("aria-labelledby");
  });

  it("KHÔNG còn <label> trỏ vào div — chính nó làm getByLabelText ném lỗi", () => {
    renderWithProviders(
      <ModernField id="plans" label="Gói">
        <button type="button">chip</button>
      </ModernField>,
    );
    const label = document.querySelector("label");
    // Hoặc không có <label> nào, hoặc nếu có thì nó không được trỏ vào group.
    expect(label?.getAttribute("for") ?? null).not.toBe("plans");
  });

  it("hint dựng tooltip cạnh nhãn mà không chiếm tên của group", () => {
    renderWithProviders(
      <ModernField id="visibility" label="Hiển thị" hint="Ai xem được khoá học">
        <button type="button">Công khai</button>
      </ModernField>,
    );
    expect(
      screen.getByRole("button", { name: "More information about Hiển thị" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Hiển thị" })).toBeInTheDocument();
  });

  it("nhãn dùng bậc subtitle2 của skin (14px/600), không phải caption 13px", () => {
    renderWithProviders(
      <ModernField id="plans" label="Gói">
        <button type="button">chip</button>
      </ModernField>,
    );
    const cs = getComputedStyle(screen.getByText("Gói"));
    // jsdom 31 resolves 0.875rem to px (14px at 16px root).
    expect(cs.fontSize).toBe("14px");
  });
});
