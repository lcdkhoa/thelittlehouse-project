import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernButton from "@/components/ModernButton";
import ModernPanel from "./index";

/**
 * ModernPanel — the framed content surface. Header (title · count · action) is
 * optional; toolbar and body are slots. These cover the header-presence logic
 * and that every slot renders.
 */

describe("<ModernPanel />", () => {
  it("renders title, count, action and body", () => {
    renderWithProviders(
      <ModernPanel title="Gói dịch vụ" count={3} action={<ModernButton>Thêm gói</ModernButton>}>
        <div>Body content</div>
      </ModernPanel>,
    );
    expect(screen.getByRole("heading", { name: "Gói dịch vụ" })).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thêm gói" })).toBeInTheDocument();
    expect(screen.getByText("Body content")).toBeInTheDocument();
  });

  it("renders the toolbar and description slots", () => {
    renderWithProviders(
      <ModernPanel
        title="Danh sách"
        description="Mô tả phụ"
        toolbar={<input aria-label="search" />}
      >
        <div>rows</div>
      </ModernPanel>,
    );
    expect(screen.getByText("Mô tả phụ")).toBeInTheDocument();
    expect(screen.getByLabelText("search")).toBeInTheDocument();
  });

  it("omits the header when there is no title or action", () => {
    renderWithProviders(
      <ModernPanel>
        <div>just a frame</div>
      </ModernPanel>,
    );
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByText("just a frame")).toBeInTheDocument();
  });
});
