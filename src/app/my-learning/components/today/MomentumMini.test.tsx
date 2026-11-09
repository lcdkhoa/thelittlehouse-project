import { describe, expect, it } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../../test/render";
import MomentumMini from "./MomentumMini";
import type { MomentumInput } from "../../utils/momentum";

describe("MomentumMini", () => {
  const input: MomentumInput = {
    completedAtISO: [new Date().toISOString()],
    completedCount: 15,
    coursesCompletedCount: 1,
    certificateCount: 1,
  };

  it("hiển thị chuỗi ngày, cấp độ và XP", () => {
    renderWithProviders(<MomentumMini input={input} />, { locale: "vi" });

    // Completed count 15 => XP = 150, Level = Math.floor(150 / 100) + 1 = 2
    expect(screen.getByText(/1 ngày liền/i)).toBeInTheDocument();
    expect(screen.getByText(/Cấp 2 · 150 XP/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Xem thành tích/i })).toBeInTheDocument();
  });

  it("mở dialog chứa MomentumPanel khi bấm 'Xem thành tích'", () => {
    renderWithProviders(<MomentumMini input={input} />, { locale: "vi" });

    const btn = screen.getByRole("button", { name: /Xem thành tích/i });
    fireEvent.click(btn);

    // Dialog mở ra và hiển thị MomentumPanel (với testid momentum-panel)
    expect(screen.getByTestId("momentum-panel")).toBeInTheDocument();
  });
});
