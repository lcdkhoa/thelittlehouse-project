import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../../test/render";
import StudentStarterCard from "./StudentStarterCard";

describe("StudentStarterCard", () => {
  it("hiện 3 bước theo thứ tự và nút tìm khoá học", () => {
    renderWithProviders(<StudentStarterCard />, { locale: "vi" });

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Mở link của thầy cô");
    expect(items[1]).toHaveTextContent("Ghi danh vào khoá");
    expect(items[2]).toHaveTextContent("Học bài đầu tiên");

    const cta = screen.getByRole("link", { name: /tìm khoá học/i });
    expect(cta).toHaveAttribute("href", "/courses");
  });
});
