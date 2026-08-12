import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import { GraduationCapIcon } from "@/components/icons";
import ModernEmptyState from "./index";

/**
 * ModernEmptyState — shared "nothing here yet" card. Optional title + action are
 * conditionally rendered.
 */

describe("<ModernEmptyState />", () => {
  it("renders the description and icon", () => {
    renderWithProviders(
      <ModernEmptyState icon={<span data-testid="ic">◦</span>} description="No courses yet" />,
    );
    expect(screen.getByText("No courses yet")).toBeInTheDocument();
    expect(screen.getByTestId("ic")).toBeInTheDocument();
  });

  it("omits the title and action when not provided", () => {
    renderWithProviders(<ModernEmptyState icon={<span>◦</span>} description="Empty" />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("renders the title and action when provided", () => {
    renderWithProviders(
      <ModernEmptyState
        icon={<span>◦</span>}
        title="Nothing here"
        description="Empty"
        action={<button type="button">Do it</button>}
      />,
    );
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Do it" })).toBeInTheDocument();
  });
});

describe("ModernEmptyState — cỡ icon (Đ-9a, D-383)", () => {
  it("icon dựng ra đúng 32px dạng ATTRIBUTE của SVG", () => {
    // Vì sao assert attribute chứ không phải style: IconBase ghi width/height làm
    // attribute SVG (IconBase.tsx:45-46). CSS `font-size` KHÔNG đổi được attribute
    // — đó chính là lý do `"& > svg": { fontSize: 38 }` là code chết.
    const { container } = renderWithProviders(
      <ModernEmptyState icon={<GraduationCapIcon size={32} />} description="trống" />,
    );
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("width")).toBe("32");
    expect(svg?.getAttribute("height")).toBe("32");
  });

  it("KHÔNG còn quy tắc fontSize trên ô chứa icon (code chết đã xoá)", () => {
    // jsdom CÓ áp rule của class Emotion (đã dò thực nghiệm), nên đọc được
    // fontSize đã tính trên chính ô đó. Trước khi xoá, đây là "38px".
    const { container } = renderWithProviders(
      <ModernEmptyState icon={<GraduationCapIcon size={32} />} description="trống" />,
    );
    const svg = container.querySelector("svg") as unknown as HTMLElement;
    expect(getComputedStyle(svg).fontSize).not.toBe("38px");
  });
});

describe("ModernEmptyState — chuẩn hoá prop sx", () => {
  it("nhận sx dạng MẢNG", () => {
    const { container } = renderWithProviders(
      <ModernEmptyState
        icon={<GraduationCapIcon size={32} />}
        description="x"
        sx={[{ opacity: 0.5 }]}
      />,
    );
    expect(getComputedStyle(container.firstElementChild as HTMLElement).opacity).toBe("0.5");
  });

  it("nhận sx dạng OBJECT đơn", () => {
    const { container } = renderWithProviders(
      <ModernEmptyState
        icon={<GraduationCapIcon size={32} />}
        description="x"
        sx={{ opacity: 0.25 }}
      />,
    );
    expect(getComputedStyle(container.firstElementChild as HTMLElement).opacity).toBe("0.25");
  });
});
