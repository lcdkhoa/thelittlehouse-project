import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../../test/render";
import CourseTable, { type CourseCardRow } from "./CourseTable";

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push }) }));

beforeEach(() => push.mockClear());

const course = (over: Partial<CourseCardRow> = {}): CourseCardRow => ({
  id: "c1",
  title: "English A2",
  relation: "owner",
  students: 28,
  avgPercent: 64,
  pending: 0,
  alerts: 0,
  ...over,
});

describe("CourseTable", () => {
  it("shows an empty state when the teacher teaches no class", () => {
    renderWithProviders(<CourseTable courses={[]} />, { locale: "en" });
    expect(screen.getByText(/not teaching any class/i)).toBeInTheDocument();
  });

  it("links each row to its class and shows students and progress", () => {
    renderWithProviders(<CourseTable courses={[course()]} />, { locale: "en" });
    expect(screen.getByRole("link", { name: "English A2" })).toHaveAttribute(
      "href",
      "/teach/classroom/c1",
    );
    expect(screen.getByText("28")).toBeInTheDocument();
    expect(screen.getByText("64%")).toBeInTheDocument();
  });

  it("clicking anywhere on the row opens the class", () => {
    renderWithProviders(<CourseTable courses={[course()]} />, { locale: "en" });
    fireEvent.click(screen.getByText("28"));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1");
  });

  it("status chips: pending links to the filtered lessons tab, alert shows, clear shows when idle", () => {
    renderWithProviders(
      <CourseTable
        courses={[
          course({ id: "a", title: "Busy", pending: 3, alerts: 1 }),
          course({ id: "b", title: "Idle" }),
        ]}
      />,
      { locale: "en" },
    );
    expect(screen.getByRole("link", { name: /3 to grade/i })).toHaveAttribute(
      "href",
      "/teach/classroom/a/lessons?filter=need-grading",
    );
    expect(screen.getByText(/1 alerts/i)).toBeInTheDocument();
    expect(screen.getByText(/Nothing pending/i)).toBeInTheDocument();
  });

  it("ctrl/cmd-click on the course title leaves the current tab alone (opens in a new tab only)", () => {
    renderWithProviders(<CourseTable courses={[course()]} />, { locale: "en" });
    const title = screen.getByRole("link", { name: "English A2" });
    fireEvent.click(title, { ctrlKey: true });
    fireEvent.click(title, { metaKey: true });
    expect(push).not.toHaveBeenCalled();
  });

  it("clicking the pending chip does not also open the class (no double navigation)", () => {
    renderWithProviders(<CourseTable courses={[course({ pending: 2 })]} />, { locale: "en" });
    fireEvent.click(screen.getByRole("link", { name: /2 to grade/i }));
    expect(push).not.toHaveBeenCalled();
  });

  it("marks a class I co-teach — and only that one", () => {
    renderWithProviders(<CourseTable courses={[course({ relation: "coTeacher" })]} />, {
      locale: "en",
    });
    expect(screen.getByText("Co-teaching")).toBeInTheDocument();
    expect(screen.queryByText("Admin view")).not.toBeInTheDocument();
  });

  it("an admin on someone else's course sees 'Admin view', never 'Co-teaching'", () => {
    renderWithProviders(<CourseTable courses={[course({ relation: "admin" })]} />, {
      locale: "en",
    });
    expect(screen.getByText("Admin view")).toBeInTheDocument();
    expect(screen.queryByText("Co-teaching")).not.toBeInTheDocument();
  });

  it("the owner sees no relation badge at all", () => {
    renderWithProviders(<CourseTable courses={[course()]} />, { locale: "en" });
    expect(screen.queryByText("Co-teaching")).not.toBeInTheDocument();
    expect(screen.queryByText("Admin view")).not.toBeInTheDocument();
  });

  describe("pager", () => {
    const pager = {
      page: 2,
      pageSize: 8,
      total: 20,
      basePath: "/teach/classroom",
      params: { course: "c1", inbox: "overdue", inboxPage: "3" },
    };

    it("header counts ALL courses, not the rows of this page", () => {
      renderWithProviders(<CourseTable courses={[course()]} pager={pager} />, { locale: "en" });
      expect(screen.getByRole("heading").parentElement).toHaveTextContent("20");
      expect(
        screen.getByText(
          (_, el) => el?.tagName === "P" && el?.textContent === "Showing 9–16 of 20",
        ),
      ).toBeInTheDocument();
    });

    it("page links keep the other table's state and use their own param names", () => {
      renderWithProviders(<CourseTable courses={[course()]} pager={pager} />, { locale: "en" });
      const href = screen.getByRole("link", { name: /page 3/i }).getAttribute("href") ?? "";
      expect(href).toContain("coursePage=3");
      expect(href).toContain("inbox=overdue");
      expect(href).toContain("inboxPage=3");
      expect(href).not.toContain("page=3&");
    });

    it("page 1 omits the param so the canonical URL stays clean", () => {
      renderWithProviders(<CourseTable courses={[course()]} pager={{ ...pager, page: 1 }} />, {
        locale: "en",
      });
      const href = screen.getByRole("link", { name: /page 1/i }).getAttribute("href") ?? "";
      expect(href).not.toContain("coursePage");
    });

    it("renders no pager without one (single-page callers)", () => {
      renderWithProviders(<CourseTable courses={[course()]} />, { locale: "en" });
      expect(screen.queryByRole("navigation", { name: /pagination/i })).not.toBeInTheDocument();
    });
  });
});
