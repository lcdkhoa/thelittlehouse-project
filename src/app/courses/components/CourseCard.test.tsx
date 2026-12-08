import { describe, expect, it, vi, beforeEach } from "vitest";
import type { ReactNode } from "react";
import { renderWithProviders, screen } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import CourseCard, { type ClientCourse, type CourseCardProps } from "./CourseCard";

/**
 * `CourseCard` là MỘT thẻ dùng cho ba bề mặt duyệt (`/courses`, trang môn, trang
 * cấp học), nên mọi nhánh ở đây hỏng là hỏng cả ba. Suite chạy với
 * `LocaleProvider` THẬT: assert theo câu người dùng đọc được, không theo khoá —
 * khoá i18n thiếu sẽ lộ ra ngay ở đây thay vì lặng lẽ hiện chuỗi thô.
 *
 * `ModernFavoriteButton` KHÔNG stub (stub thiếu prop là assert không bao giờ đỏ
 * được), chỉ mock ba context nó cần.
 */

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1", role: "student" }, isAuthenticated: true }),
}));

function course(over: Partial<ClientCourse> = {}): ClientCourse {
  return {
    id: "c1",
    slug: "toan-6",
    title: "Toán lớp 6",
    excerpt: "Đại số và hình học cơ bản",
    coverImage: null,
    coverPosition: null,
    category: null,
    level: "MOI_CAP",
    tags: [],
    accentKey: null,
    visibility: "PUBLIC",
    sortOrder: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    owner: null,
    modules: [],
    ...over,
  };
}

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function renderCard(over: Partial<CourseCardProps> = {}, locale: "vi" | "en" = "en") {
  const props: CourseCardProps = {
    course: course(),
    progress: { total: 0, completed: 0, percent: 0 },
    levelLabel: (lvl) => `level:${lvl}`,
    ...over,
  };
  return renderWithProviders(withSnackbar(<CourseCard {...props} />), { locale });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("CourseCard — thân thẻ", () => {
  it("dẫn tới trang khoá học theo slug và bày tiêu đề + mô tả ngắn", () => {
    renderCard();

    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/courses/toan-6");
    expect(screen.getByText("Toán lớp 6")).toBeInTheDocument();
    expect(screen.getByText("Đại số và hình học cơ bản")).toBeInTheDocument();
  });

  it("đếm module theo số module, đếm bài theo progress.total, và CỘNG thời lượng", () => {
    renderCard({
      course: course({
        modules: [
          {
            id: "m1",
            lessons: [
              { id: "l1", optional: false, estimatedMinutes: 15 },
              // `null` phải bị bỏ qua chứ không thành NaN.
              { id: "l2", optional: false, estimatedMinutes: null },
            ],
          },
          { id: "m2", lessons: [{ id: "l3", optional: true, estimatedMinutes: 5 }] },
        ],
      }),
      progress: { total: 3, completed: 0, percent: 0 },
    });

    expect(screen.getByText("2 modules")).toBeInTheDocument();
    expect(screen.getByText("3 lessons")).toBeInTheDocument();
    expect(screen.getByText("20 min")).toBeInTheDocument();
  });
});

describe("CourseCard — chip trạng thái", () => {
  it.each([
    ["DRAFT", "Draft"],
    ["PRIVATE", "Private"],
    ["PUBLIC", "Public"],
  ])("khoá %s mang chip %s", (visibility, label) => {
    renderCard({ course: course({ visibility }) });
    expect(screen.getByText(label)).toBeInTheDocument();
  });
});

describe("CourseCard — chip cấp học", () => {
  it('ẩn chip khi cấp là "MOI_CAP" (mọi cấp — không nói lên điều gì)', () => {
    renderCard({ course: course({ level: "MOI_CAP" }) });
    expect(screen.queryByText("level:MOI_CAP")).not.toBeInTheDocument();
  });

  it("ẩn chip khi cấp rỗng", () => {
    renderCard({ course: course({ level: "" }) });
    expect(screen.queryByText(/^level:/)).not.toBeInTheDocument();
  });

  it("bày chip qua levelLabel khi có cấp thật", () => {
    renderCard({ course: course({ level: "THCS" }) });
    expect(screen.getByText("level:THCS")).toBeInTheDocument();
  });
});

describe("CourseCard — chip môn học (song ngữ)", () => {
  it("đọc tên môn theo locale đang dùng, không index thẳng vào field", () => {
    const cat = { slug: "toan", name: { vi: "Toán học", en: "Mathematics" } };

    renderCard({ course: course({ category: cat }) }, "vi");
    expect(screen.getAllByText("Toán học").length).toBeGreaterThan(0);
    expect(screen.queryByText("Mathematics")).not.toBeInTheDocument();
  });

  it("dùng bản tiếng Anh khi locale là en", () => {
    const cat = { slug: "toan", name: { vi: "Toán học", en: "Mathematics" } };

    renderCard({ course: course({ category: cat }) }, "en");
    expect(screen.getAllByText("Mathematics").length).toBeGreaterThan(0);
  });

  it("không có môn thì không có chip môn nào", () => {
    renderCard({ course: course({ category: null }) });
    // Chỉ còn chip trạng thái trong hàng trên.
    expect(screen.queryByText("Toán học")).not.toBeInTheDocument();
  });
});

describe("CourseCard — nút yêu thích", () => {
  it("không bày nút khi canFavorite false", () => {
    renderCard({ canFavorite: false });
    expect(screen.queryByRole("button", { name: "Add to favorites" })).not.toBeInTheDocument();
  });

  it("bày nút ở trạng thái CHƯA thích khi favorited false", () => {
    renderCard({ canFavorite: true, favorited: false });
    expect(screen.getByRole("button", { name: "Add to favorites" })).toBeInTheDocument();
  });

  it("bày nút ở trạng thái ĐÃ thích khi favorited true", () => {
    renderCard({ canFavorite: true, favorited: true });
    expect(screen.getByRole("button", { name: "Remove from favorites" })).toBeInTheDocument();
  });
});

describe("CourseCard — giáo viên phụ trách", () => {
  it("không có owner thì không có dòng giáo viên", () => {
    renderCard({ course: course({ owner: null }) });
    expect(screen.queryByText("Cô Lan")).not.toBeInTheDocument();
  });

  it("có owner nhưng không có ảnh thì lấy chữ cái đầu của tên", () => {
    renderCard({ course: course({ owner: { name: "cô lan", image: null } }) });
    expect(screen.getByText("cô lan")).toBeInTheDocument();
    expect(screen.getByText("C")).toBeInTheDocument();
  });
});

describe("CourseCard — ảnh bìa", () => {
  // `sx` biên dịch ra class Emotion nên `el.style` LUÔN rỗng ở đây —
  // `getComputedStyle` mới đọc được rule đã chèn. Đọc sai chỗ là ra một ca xanh
  // rỗng (khẳng định `''` bằng `''`).
  it("dùng ảnh bìa với vị trí do giáo viên chọn", () => {
    const { container } = renderCard({
      course: course({ coverImage: "https://cdn/x.png", coverPosition: "top" }),
    });

    const cover = container.querySelector(".course-cover-image") as HTMLElement;
    const css = getComputedStyle(cover);
    expect(css.backgroundImage).toContain("https://cdn/x.png");
    // jsdom 31 chuẩn hoá cặp <x> <y> về phần trăm.
    expect(css.backgroundPosition).toBe("50% 0%");
  });

  it("không có ảnh bìa thì rơi về nền gradient, không phải url ảnh", () => {
    const { container } = renderCard({ course: course({ coverImage: null }) });

    const cover = container.querySelector(".course-cover-image") as HTMLElement;
    expect(getComputedStyle(cover).backgroundImage).not.toContain("url(");
  });

  it("không truyền coverPosition thì canh giữa", () => {
    const { container } = renderCard({
      course: course({ coverImage: "https://cdn/x.png", coverPosition: null }),
    });

    const cover = container.querySelector(".course-cover-image") as HTMLElement;
    expect(getComputedStyle(cover).backgroundPosition).toBe("50% 50%");
  });
});

describe("CourseCard — màu nhấn của khoá", () => {
  it("khoá có accentKey hợp lệ thì gắn biến --card-accent", () => {
    const { container } = renderCard({ course: course({ accentKey: "lake" }) });

    const card = container.querySelector(".MuiCard-root") as HTMLElement;
    expect(card.getAttribute("style")).toContain("--card-accent");
  });

  it("accentKey lạ bị bỏ qua chứ không đẩy chuỗi rác vào CSS", () => {
    const { container } = renderCard({ course: course({ accentKey: "neon-pink" }) });

    const card = container.querySelector(".MuiCard-root") as HTMLElement;
    expect(card.getAttribute("style") ?? "").not.toContain("--card-accent");
  });
});

describe("CourseCard — tiến độ", () => {
  const enrolled = [{ id: "e1", enrolledAt: "2026-02-01T00:00:00.000Z", lastLessonId: null }];

  it("chưa ghi danh thì không có vùng tiến độ nào", () => {
    renderCard({ progress: { total: 4, completed: 2, percent: 50 } });

    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText("Enrolled")).not.toBeInTheDocument();
  });

  it("đã ghi danh và chưa xong thì bày phần trăm + thanh tiến độ", () => {
    renderCard({
      course: course({ enrollments: enrolled }),
      progress: { total: 4, completed: 2, percent: 50 },
    });

    expect(screen.getByText("Enrolled")).toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
  });

  it("đạt 100% thì đổi sang nhãn hoàn thành và bỏ thanh tiến độ", () => {
    renderCard({
      course: course({ enrollments: enrolled }),
      progress: { total: 4, completed: 4, percent: 100 },
    });

    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText("100%")).not.toBeInTheDocument();
  });
});

describe("CourseCard — ảnh bìa không tin được (D-460 H2)", () => {
  it("giữ payload bên trong cặp ngoặc kép của url() nên nó không thành khai báo CSS", () => {
    const { container } = renderCard({
      course: course({ coverImage: "https://x.test/a.png);position:fixed;inset:0" }),
    });

    const cover = container.querySelector(".course-cover-image") as HTMLElement;
    const css = getComputedStyle(cover);
    expect(css.position).not.toBe("fixed");
    expect(css.backgroundImage).toContain('url("https://x.test/a.png);position:fixed;inset:0")');
  });

  it("bỏ ảnh bìa javascript: và rơi về khung nền gradient", () => {
    const { container } = renderCard({ course: course({ coverImage: "javascript:alert(1)" }) });

    const cover = container.querySelector(".course-cover-image") as HTMLElement;
    expect(getComputedStyle(cover).backgroundImage).not.toContain("javascript");
  });

  it("bỏ coverPosition chứa `}` nên không chèn được rule trang (D-460 R1)", () => {
    const { container } = renderCard({
      course: course({
        coverImage: "https://x.test/a.png",
        coverPosition: "center}body{display:none",
      }),
    });

    const cover = container.querySelector(".course-cover-image") as HTMLElement;
    expect(getComputedStyle(document.body).display).not.toBe("none");
    expect(getComputedStyle(cover).backgroundPosition).not.toContain("body");
  });

  it("vẫn dùng vị trí % % hợp lệ do giáo viên chọn", () => {
    const { container } = renderCard({
      course: course({ coverImage: "https://x.test/a.png", coverPosition: "48% 7%" }),
    });

    const cover = container.querySelector(".course-cover-image") as HTMLElement;
    expect(getComputedStyle(cover).backgroundPosition).toBe("48% 7%");
  });
});
