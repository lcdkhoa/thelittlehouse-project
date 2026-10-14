import { describe, expect, it } from "vitest";
import { fireEvent } from "@testing-library/react";
import { renderWithProviders, screen } from "../../../../test/render";
import LessonInstructions from "./LessonInstructions";

describe("LessonInstructions", () => {
  it("mặc định dùng tiêu đề chung, mở sẵn, bấm thì thu gọn", () => {
    renderWithProviders(
      <LessonInstructions>
        <p>Body</p>
      </LessonInstructions>,
      { locale: "vi" },
    );
    const toggle = screen.getByRole("button", { name: /Thông tin bài học/ });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("nhận tiêu đề riêng", () => {
    renderWithProviders(
      <LessonInstructions title="Hướng dẫn của giáo viên">
        <p>Body</p>
      </LessonInstructions>,
      { locale: "vi" },
    );
    expect(screen.getByRole("button", { name: /Hướng dẫn của giáo viên/ })).toBeInTheDocument();
  });
});
