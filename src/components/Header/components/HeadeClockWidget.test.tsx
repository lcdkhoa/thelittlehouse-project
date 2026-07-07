import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HeaderWeatherWidget from "./HeadeClockWidget";
import { useClockTick } from "../../../hooks/useClockTick";

// Mock hook useClockTick
vi.mock("../../../hooks/useClockTick", () => ({
  useClockTick: vi.fn(),
}));

describe("HeaderWeatherWidget Component", () => {
  it("renders hours, minutes, and seconds properly according to design B", () => {
    vi.mocked(useClockTick).mockReturnValue({
      timeStr: "13:05:09",
      dateStr: "Tue, 7 Jul 2026",
    });

    render(<HeaderWeatherWidget />);

    // Kiểm tra xem giờ/phút (13:05) có xuất hiện
    expect(screen.getByText("13:05")).toBeInTheDocument();

    // Kiểm tra xem giây (:09) có xuất hiện
    expect(screen.getByText(":09")).toBeInTheDocument();
  });
});
