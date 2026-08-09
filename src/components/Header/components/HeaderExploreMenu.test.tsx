import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Bộ icon theo môn (D-362) là tính năng có phí ⇒ component gọi `useFeature`.
// Mặc định trong các test cũ: KHÔNG có quyền, tức đúng hình dạng menu trước
// khi bộ icon tồn tại — chúng phải xanh y như cũ.
const featureAllowed = vi.fn(() => false);
vi.mock("@/contexts/EntitlementContext", () => ({
  useFeature: () => ({ allowed: featureAllowed(), requiredPlan: null }),
}));
import { renderWithProviders, screen, userEvent, within } from "../../../../test/render";
import type { NavCategoryGroup } from "@/lib/nav-categories";
import HeaderExploreMenu from "./HeaderExploreMenu";

const GROUPS: NavCategoryGroup[] = [
  {
    group: "khtn-cong-nghe",
    groupName: { en: "Natural Sciences & Technology", vi: "Khoa học tự nhiên & Công nghệ" },
    items: [
      { slug: "toan", name: { en: "Mathematics", vi: "Toán học" }, icon: null },
      { slug: "vat-ly", name: { en: "Physics", vi: "Vật lý" }, icon: null },
    ],
  },
  {
    group: "khxh-nhan-van",
    groupName: { en: "Social Sciences & Humanities", vi: "Khoa học xã hội & Nhân văn" },
    items: [
      {
        slug: "gdkt-pl",
        name: { en: "Economics & Law", vi: "Giáo dục kinh tế & pháp luật" },
        icon: null,
      },
    ],
  },
];

beforeEach(() => {
  featureAllowed.mockReturnValue(false);
});

/** Bọc controlled component thành uncontrolled cho tiện test tương tác. */
function Harness({ groups = GROUPS }: { groups?: NavCategoryGroup[] }) {
  const [open, setOpen] = useState(false);
  return <HeaderExploreMenu groups={groups} open={open} onOpenChange={setOpen} />;
}

describe("HeaderExploreMenu", () => {
  it("đóng mặc định: nút có aria-expanded=false và panel không tồn tại", () => {
    renderWithProviders(<Harness />, { locale: "vi" });
    const btn = screen.getByRole("button", { name: "Khám phá" });
    expect(btn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("navigation", { name: "Khám phá" })).not.toBeInTheDocument();
  });

  it("bấm mở panel: 2 cột, tiêu đề nhóm và môn đúng tiếng Việt", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Khám phá" }));

    const panel = screen.getByRole("navigation", { name: "Khám phá" });
    expect(within(panel).getByText("Khoa học tự nhiên & Công nghệ")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Toán học" })).toHaveAttribute(
      "href",
      "/courses/category/toan",
    );
    expect(
      within(panel).getByRole("link", { name: "Giáo dục kinh tế & pháp luật" }),
    ).toHaveAttribute("href", "/courses/category/gdkt-pl");
    expect(screen.getByRole("button", { name: "Khám phá" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("đổi locale sang en đổi nhãn mà KHÔNG đổi slug trong link", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, { locale: "en" });
    await user.click(screen.getByRole("button", { name: "Explore" }));
    const panel = screen.getByRole("navigation", { name: "Explore" });
    expect(within(panel).getByRole("link", { name: "Mathematics" })).toHaveAttribute(
      "href",
      "/courses/category/toan",
    );
  });

  it("rãnh cấp học tách riêng, đủ 6 giá trị, link tới trang cấp học chứ không phải trang môn", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Khám phá" }));
    const panel = screen.getByRole("navigation", { name: "Khám phá" });

    expect(within(panel).getByText("Theo cấp học")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Tiểu học" })).toHaveAttribute(
      "href",
      "/courses/level/tieu-hoc",
    );
    expect(within(panel).getByRole("link", { name: "Mọi cấp độ" })).toHaveAttribute(
      "href",
      "/courses/level/moi-cap",
    );
    // Đếm bằng href chứ KHÔNG bằng regex tên: "Toán học" cũng khớp /học/, đếm
    // theo tên sẽ gộp nhầm link môn vào và test không bao giờ đỏ được.
    expect(panel.querySelectorAll('a[href^="/courses/level/"]')).toHaveLength(6);
    // Và không có link cấp học nào lẫn sang trục môn (hai trục phải tách).
    expect(panel.querySelectorAll('a[href^="/courses/category/"]')).toHaveLength(3);
  });

  it("DB chưa seed Category ⇒ trạng thái trống tử tế, không phải panel trắng", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness groups={[]} />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Khám phá" }));
    const panel = screen.getByRole("navigation", { name: "Khám phá" });
    expect(within(panel).getByText("Chưa có môn học nào để khám phá.")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Xem tất cả khóa học" })).toHaveAttribute(
      "href",
      "/courses",
    );
    // Rãnh cấp học vẫn có ích khi chưa có môn nào.
    expect(within(panel).getByRole("link", { name: "Tiểu học" })).toBeInTheDocument();
  });

  it("Escape đóng panel và TRẢ FOCUS về nút", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, { locale: "vi" });
    const btn = screen.getByRole("button", { name: "Khám phá" });
    await user.click(btn);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("navigation", { name: "Khám phá" })).not.toBeInTheDocument();
    expect(btn).toHaveFocus();
  });

  it("bấm ra ngoài đóng panel", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <div>
        <Harness />
        <button type="button">ngoài</button>
      </div>,
      { locale: "vi" },
    );
    await user.click(screen.getByRole("button", { name: "Khám phá" }));
    await user.click(screen.getByRole("button", { name: "ngoài" }));
    expect(screen.queryByRole("navigation", { name: "Khám phá" })).not.toBeInTheDocument();
  });

  it("bấm một môn thì panel đóng (không để menu dính lại sau điều hướng)", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Khám phá" }));
    await user.click(screen.getByRole("link", { name: "Toán học" }));
    expect(screen.queryByRole("navigation", { name: "Khám phá" })).not.toBeInTheDocument();
  });

  it("aria-controls trỏ đúng id của panel", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, { locale: "vi" });
    const btn = screen.getByRole("button", { name: "Khám phá" });
    await user.click(btn);
    const panel = screen.getByRole("navigation", { name: "Khám phá" });
    expect(btn.getAttribute("aria-controls")).toBe(panel.id);
  });
});

// ── Bộ icon theo môn (D-362) ─────────────────────────────────────────────────
describe("HeaderExploreMenu · bộ icon theo môn", () => {
  const iconsIn = (label: string) =>
    screen.getByRole("link", { name: new RegExp(label) }).querySelectorAll("svg").length;

  it("không có quyền ⇒ menu y hệt như trước, không icon nào", async () => {
    featureAllowed.mockReturnValue(false);
    renderWithProviders(<Harness />, { locale: "vi" });
    await userEvent.click(screen.getByRole("button"));
    expect(iconsIn("Toán học")).toBe(0);
    // Nhãn môn vẫn còn nguyên — cổng ẩn icon, không ẩn cả môn.
    expect(screen.getByRole("link", { name: /Toán học/ })).toBeInTheDocument();
  });

  it("có quyền ⇒ mỗi môn có glyph riêng của môn đó", async () => {
    featureAllowed.mockReturnValue(true);
    renderWithProviders(<Harness />, { locale: "vi" });
    await userEvent.click(screen.getByRole("button"));
    expect(iconsIn("Toán học")).toBe(1);
    expect(iconsIn("Vật lý")).toBe(1);
    expect(iconsIn("Giáo dục kinh tế")).toBe(1);
  });

  it("môn lạ ⇒ không icon, và KHÔNG rơi vào một icon mặc định sai nghĩa", async () => {
    featureAllowed.mockReturnValue(true);
    const groups: NavCategoryGroup[] = [
      {
        group: "g",
        groupName: "Nhóm",
        items: [{ slug: "mon-hoan-toan-moi", name: "Môn mới", icon: null }],
      },
    ];
    renderWithProviders(<Harness groups={groups} />, { locale: "vi" });
    await userEvent.click(screen.getByRole("button"));
    expect(iconsIn("Môn mới")).toBe(0);
  });

  it("khoá lưu trong Category.icon thắng mặc định theo slug", async () => {
    featureAllowed.mockReturnValue(true);
    const groups: NavCategoryGroup[] = [
      {
        group: "g",
        groupName: "Nhóm",
        items: [{ slug: "toan", name: "Toán học", icon: "flask" }],
      },
    ];
    const { container } = renderWithProviders(<Harness groups={groups} />, { locale: "vi" });
    await userEvent.click(screen.getByRole("button"));
    const rendered = container.querySelector('a[href*="/category/toan"] svg')?.innerHTML ?? "";
    expect(rendered).toContain("M9.5 3v5.5"); // FlaskIcon, không phải CalculatorIcon
  });
});
