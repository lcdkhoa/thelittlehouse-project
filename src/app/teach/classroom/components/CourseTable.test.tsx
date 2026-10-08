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
});
