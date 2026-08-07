import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders, userEvent } from "../../../../test/render";
import UsersTable from "./UsersTable";

const push = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

function user(over: Partial<React.ComponentProps<typeof UsersTable>["users"][number]> = {}) {
  return {
    id: "u1",
    name: "Khoa",
    email: "khoa@example.com",
    role: "student",
    banned: false,
    createdAt: "2026-07-01T09:30:00.000Z",
    tier: "free",
    isDemo: false,
    ...over,
  };
}

function renderTable(over: Partial<React.ComponentProps<typeof UsersTable>> = {}) {
  return renderWithProviders(
    <UsersTable
      users={[user()]}
      page={1}
      total={1}
      pageSize={20}
      q=""
      role=""
      status=""
      {...over}
    />,
  );
}

/** The <tr> for a given user name. */
const rowFor = (name: string) => screen.getByText(name).closest("tr") as HTMLElement;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("UsersTable — rows", () => {
  it("shows the user's name and email", () => {
    renderTable();

    expect(screen.getByText("Khoa")).toBeInTheDocument();
    expect(screen.getByText("khoa@example.com")).toBeInTheDocument();
  });

  it("shows the empty message when nobody matches", () => {
    renderTable({ users: [], total: 0 });

    expect(screen.getByText("No users found.")).toBeInTheDocument();
  });

  it("opens a user's detail page when their row is clicked", async () => {
    const ue = userEvent.setup();
    renderTable({ users: [user({ id: "u42" })] });

    await ue.click(screen.getByText("Khoa"));

    expect(push).toHaveBeenCalledWith("/admin/users/u42");
  });
});

describe("UsersTable — role labels", () => {
  it.each([
    ["admin", "Admin"],
    ["teacher", "Teacher"],
    ["student", "Student"],
  ])("labels a %s as %s", (role, label) => {
    renderTable({ users: [user({ role })] });

    expect(within(rowFor("Khoa")).getByText(label)).toBeInTheDocument();
  });

  it("falls back to the student label for a user with no role", () => {
    // A null role must not render an empty chip.
    renderTable({ users: [user({ role: null })] });

    expect(within(rowFor("Khoa")).getByText("Student")).toBeInTheDocument();
  });
});

describe("UsersTable — status", () => {
  it("marks an active user", () => {
    renderTable({ users: [user({ banned: false })] });

    expect(within(rowFor("Khoa")).getByText("Active")).toBeInTheDocument();
  });

  it("marks a banned user", () => {
    renderTable({ users: [user({ banned: true })] });

    expect(within(rowFor("Khoa")).getByText("Banned")).toBeInTheDocument();
  });
});

describe("UsersTable — plan (tier)", () => {
  it.each([
    ["free", "Basic"],
    ["premium", "Premium"],
    ["ultra", "Ultra"],
  ] as const)("labels tier %s as %s", (tier, label) => {
    renderTable({ users: [user({ tier })] });

    expect(within(rowFor("Khoa")).getByText(label)).toBeInTheDocument();
  });

  it("falls back to Basic when tier is missing from the row shape used by older callers", () => {
    // Intentionally omit tier — after implementation, page always sends tier;
    // table must still render Basic if an empty string slips through.
    renderTable({ users: [user({ tier: "" })] });

    expect(within(rowFor("Khoa")).getByText("Basic")).toBeInTheDocument();
  });
});

describe("UsersTable — paging keeps the active filters", () => {
  it("carries query, role and status into the pager links", () => {
    renderTable({
      users: [user(), user({ id: "u2", name: "Lan" })],
      page: 1,
      total: 40,
      pageSize: 20,
      q: "kh",
      role: "teacher",
      status: "active",
    });

    const next = screen.getByRole("link", { name: /next/i });
    const href = next.getAttribute("href")!;
    expect(href).toContain("q=kh");
    expect(href).toContain("role=teacher");
    expect(href).toContain("status=active");
    expect(href).toContain("page=2");
  });

  it("omits empty filters from the pager links", () => {
    renderTable({ users: [user()], page: 1, total: 40, pageSize: 20 });

    const href = screen.getByRole("link", { name: /next/i }).getAttribute("href")!;
    expect(href).not.toContain("q=");
    expect(href).not.toContain("role=");
    expect(href).not.toContain("status=");
  });

  it("does not page a single-page result", () => {
    renderTable({ users: [user()], page: 1, total: 1, pageSize: 20 });

    expect(screen.queryByRole("link", { name: /next/i })).not.toBeInTheDocument();
  });
});

describe("UsersTable — demo badge", () => {
  it("shows a Demo chip for a demo account", () => {
    renderTable({ users: [user({ isDemo: true })] });
    expect(screen.getByText("Demo")).toBeInTheDocument();
  });

  it("does not show a Demo chip for a regular account", () => {
    renderTable({ users: [user({ isDemo: false })] });
    expect(screen.queryByText("Demo")).not.toBeInTheDocument();
  });
});
