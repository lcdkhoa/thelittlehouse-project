import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, within, userEvent } from "../../../test/render";
import ModernTable, { parsePageSize } from "./index";
import type { ModernTableColumn } from "./types";

/**
 * ModernTable — generic list table with loading skeletons, empty state, custom
 * cell rendering, grouping, row-click (mouse + keyboard) and URL-driven paging.
 * We assert what the user sees per branch (rows, order, empty copy, page slice),
 * not implementation calls.
 */

interface Row {
  id: string;
  name: string;
  role: string | null;
  group?: string;
}

const columns: ModernTableColumn<Row>[] = [
  { key: "name", title: "Name" },
  { key: "role", title: "Role" },
];

const rows: Row[] = [
  { id: "1", name: "Alice", role: "admin" },
  { id: "2", name: "Bob", role: "student" },
];

describe("parsePageSize", () => {
  it("keeps a valid option and rejects everything else → default 10", () => {
    expect(parsePageSize("20")).toBe(20);
    expect(parsePageSize("100")).toBe(100);
    expect(parsePageSize("7")).toBe(10); // not an option
    expect(parsePageSize(null)).toBe(10);
    expect(parsePageSize("abc")).toBe(10);
  });
});

describe("<ModernTable />", () => {
  it("renders the header + one row per datum with auto-rendered cells", () => {
    renderWithProviders(
      <ModernTable columns={columns} data={rows} rowKey="id" paginated={false} />,
    );
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
    // header cells
    expect(screen.getByRole("columnheader", { name: "Name" })).toBeInTheDocument();
  });

  it("renders a dash for null/undefined cell values", () => {
    renderWithProviders(
      <ModernTable
        columns={columns}
        data={[{ id: "1", name: "Nobody", role: null }]}
        rowKey="id"
        paginated={false}
      />,
    );
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("uses renderFn for custom cell content when provided", () => {
    const cols: ModernTableColumn<Row>[] = [
      { key: "name", title: "Name", renderFn: (r) => <span>NM:{r.name}</span> },
    ];
    renderWithProviders(
      <ModernTable columns={cols} data={rows} rowKey="id" paginated={false} />,
    );
    expect(screen.getByText("NM:Alice")).toBeInTheDocument();
  });

  it("shows the empty state with a custom message when there is no data", () => {
    renderWithProviders(
      <ModernTable
        columns={columns}
        data={[]}
        rowKey="id"
        emptyMessage="Nothing here yet"
      />,
    );
    expect(screen.getByText("Nothing here yet")).toBeInTheDocument();
    expect(screen.queryByText("Alice")).not.toBeInTheDocument();
  });

  it("falls back to a default empty message when none is given", () => {
    renderWithProviders(<ModernTable columns={columns} data={[]} rowKey="id" />);
    expect(screen.getByText("No data available.")).toBeInTheDocument();
  });

  it("shows skeleton rows (no data) while loading", () => {
    const { container } = renderWithProviders(
      <ModernTable columns={columns} data={rows} rowKey="id" loading />,
    );
    // Data is hidden behind the skeleton.
    expect(screen.queryByText("Alice")).not.toBeInTheDocument();
    expect(container.querySelectorAll(".MuiSkeleton-root").length).toBeGreaterThan(0);
  });

  it("groups consecutive rows under a group header", () => {
    const grouped: Row[] = [
      { id: "1", name: "Alice", role: "a", group: "Team A" },
      { id: "2", name: "Bob", role: "b", group: "Team A" },
      { id: "3", name: "Cara", role: "c", group: "Team B" },
    ];
    renderWithProviders(
      <ModernTable
        columns={columns}
        data={grouped}
        rowKey="id"
        paginated={false}
        groupBy={(r) => r.group!}
      />,
    );
    expect(screen.getByText("Team A")).toBeInTheDocument();
    expect(screen.getByText("Team B")).toBeInTheDocument();
  });

  it("fires onRowClick on click AND on keyboard Enter/Space (a11y parity)", async () => {
    const user = userEvent.setup();
    const onRowClick = vi.fn();
    renderWithProviders(
      <ModernTable
        columns={columns}
        data={rows}
        rowKey="id"
        paginated={false}
        onRowClick={onRowClick}
      />,
    );
    await user.click(screen.getByText("Alice"));
    expect(onRowClick).toHaveBeenCalledWith(rows[0]);

    const bobRow = screen.getByText("Bob").closest("tr")!;
    bobRow.focus();
    await user.keyboard("{Enter}");
    expect(onRowClick).toHaveBeenCalledWith(rows[1]);
    await user.keyboard(" ");
    expect(onRowClick).toHaveBeenCalledTimes(3);
  });

  it("shows the pager only when paginated + basePath are provided", () => {
    const { rerender } = renderWithProviders(
      <ModernTable
        columns={columns}
        data={rows}
        rowKey="id"
        paginated
        basePath="/admin/users"
        page={1}
        total={40}
        pageSize={10}
      />,
    );
    // 40 items / 10 per page = 4 pages → navigation is present.
    expect(screen.getByRole("navigation")).toBeInTheDocument();

    rerender(
      <ModernTable columns={columns} data={rows} rowKey="id" paginated={false} />,
    );
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("accepts a function rowKey", () => {
    // Purely that it renders without throwing on a functional key.
    renderWithProviders(
      <ModernTable
        columns={columns}
        data={rows}
        rowKey={(r) => `k-${r.id}`}
        paginated={false}
      />,
    );
    expect(screen.getByText("Alice")).toBeInTheDocument();
  });
});
