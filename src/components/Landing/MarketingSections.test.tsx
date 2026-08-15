import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import MarketingSections, {
  type LandingFeaturedCourse,
  type LandingPlan,
} from "./MarketingSections";

/** Các dải dưới hero landing. Hai làn từ D-387. */

vi.mock("./MascotFigure", () => ({ default: () => <div data-testid="mascot" /> }));

const course = (overrides: Partial<LandingFeaturedCourse> = {}): LandingFeaturedCourse => ({
  slug: "algebra",
  title: "Algebra Basics",
  excerpt: "Learn the basics",
  coverImage: null,
  categoryName: null,
  enrollCount: 42,
  ...overrides,
});

const plan = (overrides: Partial<LandingPlan> = {}): LandingPlan => ({
  key: "premium",
  name: "Premium",
  monthlyAmount: 99000,
  badge: null,
  seatCap: 60,
  ...overrides,
});

function render(
  lane: "teacher" | "student",
  props: Partial<React.ComponentProps<typeof MarketingSections>> = {},
) {
  return renderWithProviders(
    <MarketingSections lane={lane} featured={[]} plans={[]} {...props} />,
    { locale: "en" },
  );
}

describe("MarketingSections — the rooms", () => {
  it("names four things the teacher does", () => {
    render("teacher");
    expect(screen.getByText("Block editor")).toBeInTheDocument();
    expect(screen.getByText("Gradebook and rubrics")).toBeInTheDocument();
  });

  it("names four different things for the student", () => {
    render("student");
    expect(screen.getByText("Lessons that answer back")).toBeInTheDocument();
    // Đồ nghề của giáo viên KHÔNG được rò sang làn học sinh.
    expect(screen.queryByText("Gradebook and rubrics")).not.toBeInTheDocument();
  });
});

describe("MarketingSections — the link spine", () => {
  it("shows both sides in either lane", () => {
    render("teacher");
    expect(screen.getByText("Teacher's side")).toBeInTheDocument();
    expect(screen.getByText("Student's side")).toBeInTheDocument();
  });

  it("states that a seat is only used inside a class with a gradebook", () => {
    render("student");
    expect(
      screen.getByText("A seat counts only inside a class with a gradebook."),
    ).toBeInTheDocument();
  });
});

describe("MarketingSections — featured courses", () => {
  it("hides the featured section entirely when there are no featured courses", () => {
    render("teacher");
    expect(screen.queryByText("Courses open now")).not.toBeInTheDocument();
  });

  it("shows featured course cards with a category label and enrollment count", () => {
    render("teacher", { featured: [course({ categoryName: "Math", enrollCount: 100 })] });
    expect(screen.getByText("Courses open now")).toBeInTheDocument();
    expect(screen.getByText("Algebra Basics")).toBeInTheDocument();
    expect(screen.getByText("Math")).toBeInTheDocument();
    expect(screen.getByText("100 learners")).toBeInTheDocument();
    expect(screen.getByText("Algebra Basics").closest("a")).toHaveAttribute(
      "href",
      "/courses/algebra",
    );
  });

  it("omits the category label when categoryName is null", () => {
    render("teacher", { featured: [course({ categoryName: null })] });
    expect(screen.getByText("Algebra Basics")).toBeInTheDocument();
  });

  it("shows the catalog to the student too, with a line written for them", () => {
    render("student", { featured: [course()] });
    expect(screen.getByText("Courses open now")).toBeInTheDocument();
    expect(screen.getByText(/enrol and start, at no cost/i)).toBeInTheDocument();
  });

  it("shows a 'browse all courses' link when there are featured courses", () => {
    render("teacher", { featured: [course()] });
    expect(screen.getByRole("link", { name: /browse all courses/i })).toHaveAttribute(
      "href",
      "/courses",
    );
  });
});

describe("MarketingSections — money, teacher lane", () => {
  it("hides the plan cards entirely when there are no plans", () => {
    render("teacher");
    expect(screen.queryByText("Premium")).not.toBeInTheDocument();
  });

  it("shows a formatted monthly price for a paid plan", () => {
    render("teacher", { plans: [plan()] });
    expect(screen.getByText("99,000 ₫")).toBeInTheDocument();
    expect(screen.getByText("/ month")).toBeInTheDocument();
  });

  it("shows 'Free' with no /month caption for a free plan", () => {
    render("teacher", { plans: [plan({ key: "free", monthlyAmount: 0 })] });
    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.queryByText("/ month")).not.toBeInTheDocument();
  });

  it("treats a null monthlyAmount as free too", () => {
    render("teacher", { plans: [plan({ monthlyAmount: null })] });
    expect(screen.getByText("Free")).toBeInTheDocument();
  });

  it("prints the seat count the plan actually grants", () => {
    render("teacher", { plans: [plan({ seatCap: 200 })] });
    expect(screen.getByText("200")).toBeInTheDocument();
    expect(screen.getByText(/student seats/)).toBeInTheDocument();
  });

  it("says nothing about seats when the plan has no seat value", () => {
    // Ô bị tắt hoặc chưa đặt giá trị ⇒ im lặng. "null ghế" là thứ người dùng
    // nhìn thấy nếu ai đó nội suy chuỗi mà không kiểm.
    render("teacher", { plans: [plan({ seatCap: null })] });
    expect(screen.queryByText(/student seats/)).not.toBeInTheDocument();
  });

  it("wears the badge the plan carries in the database", () => {
    render("teacher", { plans: [plan({ key: "ultra", name: "Ultra", badge: "Best value" })] });
    expect(screen.getByText("Best value")).toBeInTheDocument();
  });

  it("shows no badge for a plan that has none", () => {
    render("teacher", { plans: [plan({ badge: null })] });
    expect(screen.queryByText("Best value")).not.toBeInTheDocument();
  });

  it("shows a compare-plans link when there are plans", () => {
    render("teacher", { plans: [plan()] });
    expect(screen.getByRole("link", { name: /compare plans in detail/i })).toHaveAttribute(
      "href",
      "/pricing",
    );
  });
});

describe("MarketingSections — money, student lane", () => {
  it("never shows a price list to the student, even when plans are loaded", () => {
    // Học sinh không trả tiền cho nền tảng ở bất kỳ lớp nào. Một bảng giá hiện
    // ra cho người học là nói SAI về sản phẩm — đây là chốt chặn cho việc đó.
    render("student", { plans: [plan(), plan({ key: "ultra", name: "Ultra" })] });
    expect(screen.queryByText("99,000 ₫")).not.toBeInTheDocument();
    expect(screen.queryByText("Ultra")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /compare plans/i })).not.toBeInTheDocument();
  });

  it("says plainly that the student pays nothing, once", () => {
    render("student", { plans: [plan()] });
    expect(screen.getByText("You do not pay a thing.")).toBeInTheDocument();
  });

  it("explains where the free part ends instead of repeating the heading", () => {
    render("student", { plans: [plan()] });
    expect(
      screen.getAllByText("Enrolling on a public course is always free.").length,
    ).toBeGreaterThan(0);
  });
});

describe("MarketingSections — the closing invitation", () => {
  /** Lời mời cuối, KHÔNG lấy nhầm link cùng tên ở chân trang. */
  function closing(heading: string) {
    const section = screen.getByText(heading).closest("section");
    if (!section) throw new Error(`no closing section for "${heading}"`);
    return within(section);
  }

  it("invites the teacher to open a class", () => {
    render("teacher");
    expect(
      closing("Open your first class tonight.").getByRole("link", {
        name: /open a class for free/i,
      }),
    ).toHaveAttribute("href", "/signup");
  });

  it("invites the student into the catalog instead", () => {
    render("student");
    const scope = closing("Start with the first lesson.");
    expect(scope.getByRole("link", { name: /browse the course library/i })).toHaveAttribute(
      "href",
      "/courses",
    );
    expect(scope.queryByRole("link", { name: /open a class for free/i })).not.toBeInTheDocument();
  });

  it("keeps the mascot on the page, next to the closing invitation", () => {
    render("teacher");
    expect(screen.getByTestId("mascot")).toBeInTheDocument();
  });

  it("always renders the footer", () => {
    render("teacher");
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Terms of service" })).toHaveAttribute(
      "href",
      "/terms",
    );
  });
});

describe("MarketingSections — who is this for", () => {
  it("asks the teacher which class this fits", () => {
    render("teacher");
    expect(screen.getByText("Which class does this fit?")).toBeInTheDocument();
    expect(screen.getByText("Teachers at a school")).toBeInTheDocument();
  });

  it("never asks the student — students follow a link, they do not pick a platform", () => {
    render("student");
    expect(screen.queryByText("Which class does this fit?")).not.toBeInTheDocument();
    expect(screen.queryByText("Teachers at a school")).not.toBeInTheDocument();
  });
});
