import { describe, expect, it, vi } from "vitest";
import { screen, userEvent } from "../../../test/render";
import { renderWithProviders } from "../../../test/render";
import { LANDING_COPY } from "./content";
import LaneSwitch from "./LaneSwitch";

/** Công tắc hai cửa của landing (D-387). */

function setup(lane: "teacher" | "student" = "teacher") {
  const onChange = vi.fn();
  renderWithProviders(<LaneSwitch lane={lane} onChange={onChange} copy={LANDING_COPY.vi} />, {
    locale: "vi",
  });
  return { onChange };
}

describe("LaneSwitch", () => {
  it("shows one door per lane, labelled in the reader's language", () => {
    setup();
    expect(screen.getByRole("button", { name: "Tôi là giáo viên" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tôi là học sinh" })).toBeInTheDocument();
  });

  it("marks the open door as pressed and the other as not", () => {
    setup("teacher");
    expect(screen.getByRole("button", { name: "Tôi là giáo viên" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Tôi là học sinh" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("moves the pressed state with the lane it is given", () => {
    setup("student");
    expect(screen.getByRole("button", { name: "Tôi là học sinh" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("reports the lane the visitor picked", async () => {
    const { onChange } = setup("teacher");
    await userEvent.click(screen.getByRole("button", { name: "Tôi là học sinh" }));
    expect(onChange).toHaveBeenCalledWith("student");
  });

  it("ignores a click on the door that is already open", async () => {
    // MUI gửi `null` khi bấm lại giá trị đang chọn. Nếu component chuyển tiếp
    // `null` thì trang rơi vào trạng thái không có làn nào — không nói với ai.
    const { onChange } = setup("teacher");
    await userEvent.click(screen.getByRole("button", { name: "Tôi là giáo viên" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("names the group for screen readers", () => {
    setup();
    expect(
      screen.getByRole("group", { name: LANDING_COPY.vi.shared.doorsLabel }),
    ).toBeInTheDocument();
  });
});
