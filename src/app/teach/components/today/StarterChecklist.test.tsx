import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../../test/render";
import type { TeacherStarter } from "@/lib/teacher-today";
import StarterChecklist from "./StarterChecklist";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

function makeStarter(overrides: Partial<TeacherStarter> = {}): TeacherStarter {
  return {
    hasCourse: true,
    hasLesson: true,
    hasStudent: true,
    firstCourseId: "c9",
    ...overrides,
  };
}

describe("StarterChecklist", () => {
  it("ẩn hoàn toàn khi đã xong cả 3 bước", () => {
    const { container } = renderWithProviders(<StarterChecklist starter={makeStarter()} />, {
      locale: "vi",
    });

    expect(container).toBeEmptyDOMElement();
  });

  it("chỉ thiếu bước 1 thì hiện nút tạo khoá học và bước 2/3 đã xong", () => {
    renderWithProviders(<StarterChecklist starter={makeStarter({ hasCourse: false })} />, {
      locale: "vi",
    });

    expect(screen.getByRole("button", { name: /tạo khoá học/i })).toBeInTheDocument();
    expect(screen.getAllByText("Đã xong")).toHaveLength(2);
  });

  it("thiếu bước 2 thì link làm bước này trỏ tới khoá học đầu tiên", () => {
    renderWithProviders(<StarterChecklist starter={makeStarter({ hasLesson: false })} />, {
      locale: "vi",
    });

    const link = screen.getByRole("link", { name: /làm bước này/i });
    expect(link).toHaveAttribute("href", "/teach/courses/c9");
  });

  it("thiếu bước 3 thì link làm bước này trỏ tới lớp của khoá học đầu tiên", () => {
    renderWithProviders(<StarterChecklist starter={makeStarter({ hasStudent: false })} />, {
      locale: "vi",
    });

    const link = screen.getByRole("link", { name: /làm bước này/i });
    expect(link).toHaveAttribute("href", "/teach/classroom/c9");
  });

  it("không có firstCourseId thì không hiện link làm bước này", () => {
    renderWithProviders(
      <StarterChecklist
        starter={makeStarter({ hasLesson: false, hasStudent: false, firstCourseId: null })}
      />,
      { locale: "vi" },
    );

    expect(screen.queryByRole("link", { name: /làm bước này/i })).not.toBeInTheDocument();
  });
});
