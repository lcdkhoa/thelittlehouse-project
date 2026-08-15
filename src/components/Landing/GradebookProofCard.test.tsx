import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import { LANDING_COPY } from "./content";
import GradebookProofCard from "./GradebookProofCard";

/**
 * Thẻ bằng chứng phía giáo viên trên hero (D-387) — đối xứng với
 * `HeroChapterRail` của phía học sinh.
 */

describe("GradebookProofCard", () => {
  it("shows the three states a submission can be in", () => {
    // Sổ điểm chỉ thuyết phục khi nó có cả ba: đã chấm, chờ chấm, chưa nộp. Một
    // thẻ toàn "đã chấm" không nói được việc gì đang chờ thầy cô.
    renderWithProviders(<GradebookProofCard copy={LANDING_COPY.vi} seatCap={15} />, {
      locale: "vi",
    });
    expect(screen.getByText("Đã chấm 8,5")).toBeInTheDocument();
    expect(screen.getByText("Chờ chấm")).toBeInTheDocument();
    expect(screen.getByText("Chưa nộp")).toBeInTheDocument();
  });

  it("follows the reader's language", () => {
    renderWithProviders(<GradebookProofCard copy={LANDING_COPY.en} seatCap={15} />, {
      locale: "en",
    });
    expect(screen.getByText("Not handed in")).toBeInTheDocument();
    expect(screen.queryByText("Chưa nộp")).not.toBeInTheDocument();
  });

  it("prints the seat cap it was given, not a number baked into the card", () => {
    renderWithProviders(<GradebookProofCard copy={LANDING_COPY.vi} seatCap={60} />, {
      locale: "vi",
    });
    expect(screen.getByText(/12\/60/)).toBeInTheDocument();
  });

  it("never shows more seats in use than the plan allows", () => {
    // Gói nhỏ hơn số minh hoạ ⇒ "12/6" là con số vô lý người xem sẽ bắt được.
    renderWithProviders(<GradebookProofCard copy={LANDING_COPY.vi} seatCap={6} />, {
      locale: "vi",
    });
    expect(screen.getByText(/6\/6/)).toBeInTheDocument();
    expect(screen.queryByText(/12\/6/)).not.toBeInTheDocument();
  });

  it("stays at zero when the plan allows no seats at all", () => {
    renderWithProviders(<GradebookProofCard copy={LANDING_COPY.vi} seatCap={0} />, {
      locale: "vi",
    });
    expect(screen.getByText(/0\/0/)).toBeInTheDocument();
  });
});
