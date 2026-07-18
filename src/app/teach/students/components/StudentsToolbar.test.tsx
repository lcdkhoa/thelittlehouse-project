import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../../test/render";
import StudentsToolbar from "./StudentsToolbar";

/** Search + course filter for the student roster — drives URL search params. */

const push = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push }) }));

function render(props: Partial<Parameters<typeof StudentsToolbar>[0]> = {}) {
  return renderWithProviders(
    <StudentsToolbar
      initialQuery=""
      initialCourse="all"
      courses={[{ id: "c1", title: "Algebra" }]}
      {...props}
    />,
    { locale: "en" },
  );
}

beforeEach(() => push.mockClear());

describe("StudentsToolbar", () => {
  it("pushes a trimmed query on Enter", () => {
    render();
    const search = screen.getByPlaceholderText("Search by name or email");
    fireEvent.change(search, { target: { value: "  ann  " } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/teach/students?q=ann");
  });

  it("does not add a q param for a blank query, and drops the query string entirely", () => {
    render({ initialQuery: "ann" });
    const search = screen.getByDisplayValue("ann");
    fireEvent.change(search, { target: { value: "   " } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/teach/students");
  });

  it("ignores non-Enter keys", () => {
    render();
    fireEvent.keyDown(screen.getByPlaceholderText("Search by name or email"), { key: "a" });
    expect(push).not.toHaveBeenCalled();
  });

  it("clears the search and pushes an empty query", () => {
    render({ initialQuery: "ann" });
    // ModernTextField kind=search renders a clear affordance once it has a value.
    const clearBtn = screen.getByRole("button");
    fireEvent.click(clearBtn);
    expect(push).toHaveBeenCalledWith("/teach/students");
  });

  it("pushes the selected course (preserving the current query) and keeps 'all' out of the URL", () => {
    render({ initialQuery: "ann" });
    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click(screen.getByRole("option", { name: "Algebra" }));
    expect(push).toHaveBeenCalledWith("/teach/students?q=ann&course=c1");
  });
});
