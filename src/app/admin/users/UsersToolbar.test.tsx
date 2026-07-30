import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders, userEvent } from "../../../../test/render";
import UsersToolbar from "./UsersToolbar";

const push = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

function renderToolbar(over: Partial<React.ComponentProps<typeof UsersToolbar>> = {}) {
  return renderWithProviders(
    <UsersToolbar initialQuery="" initialRole="" initialStatus="" {...over} />,
  );
}

const search = () => screen.getByPlaceholderText("Search by name or email");

/** Pick an option from one of the two MUI selects. */
async function choose(user: ReturnType<typeof userEvent.setup>, label: string, option: string) {
  await user.click(screen.getByLabelText(label));
  await user.click(screen.getByRole("option", { name: option }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("UsersToolbar — seeding from the URL", () => {
  it("shows the active query", () => {
    renderToolbar({ initialQuery: "khoa" });

    expect(search()).toHaveValue("khoa");
  });

  it("shows the active role and status filters", () => {
    renderToolbar({ initialRole: "teacher", initialStatus: "banned" });

    expect(screen.getByLabelText("Role")).toHaveTextContent("Teacher");
    expect(screen.getByLabelText("Status")).toHaveTextContent("Banned");
  });
});

describe("UsersToolbar — searching", () => {
  it("navigates on Enter with the query in the URL", async () => {
    const user = userEvent.setup();
    renderToolbar();

    await user.type(search(), "khoa{Enter}");

    expect(push).toHaveBeenCalledWith("/admin/users?q=khoa");
  });

  it("does not navigate while the user is still typing", async () => {
    const user = userEvent.setup();
    renderToolbar();

    await user.type(search(), "kho");

    expect(push).not.toHaveBeenCalled();
  });

  it("trims the query before putting it in the URL", async () => {
    const user = userEvent.setup();
    renderToolbar();

    await user.type(search(), "  khoa  {Enter}");

    expect(push).toHaveBeenCalledWith("/admin/users?q=khoa");
  });

  it("drops a whitespace-only query rather than filtering on it", async () => {
    const user = userEvent.setup();
    renderToolbar();

    await user.type(search(), "   {Enter}");

    expect(push).toHaveBeenCalledWith("/admin/users");
  });

  it("keeps the existing role and status when searching", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialRole: "teacher", initialStatus: "active" });

    await user.type(search(), "khoa{Enter}");

    expect(push).toHaveBeenCalledWith("/admin/users?q=khoa&role=teacher&status=active");
  });

  it("clears the query and navigates when the search box is cleared", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialQuery: "khoa", initialRole: "teacher" });

    await user.click(screen.getByRole("button", { name: /clear/i }));

    expect(search()).toHaveValue("");
    expect(push).toHaveBeenCalledWith("/admin/users?role=teacher");
  });
});

describe("UsersToolbar — filters", () => {
  it("navigates with the chosen role", async () => {
    const user = userEvent.setup();
    renderToolbar();

    await choose(user, "Role", "Teacher");

    expect(push).toHaveBeenCalledWith("/admin/users?role=teacher");
  });

  it("navigates with the chosen status", async () => {
    const user = userEvent.setup();
    renderToolbar();

    await choose(user, "Status", "Banned");

    expect(push).toHaveBeenCalledWith("/admin/users?status=banned");
  });

  it("combines the role filter with the live query and existing status", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialQuery: "khoa", initialStatus: "active" });

    await choose(user, "Role", "Student");

    expect(push).toHaveBeenCalledWith("/admin/users?q=khoa&role=student&status=active");
  });

  it("drops the role filter entirely when 'All roles' is chosen", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialRole: "teacher" });

    await choose(user, "Role", "All roles");

    // An empty role must vanish from the URL, not appear as `role=`.
    expect(push).toHaveBeenCalledWith("/admin/users");
  });

  it("drops the status filter entirely when 'All' is chosen", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialStatus: "banned" });

    await choose(user, "Status", "All");

    expect(push).toHaveBeenCalledWith("/admin/users");
  });

  it("navigates with the over-seat filter", async () => {
    const user = userEvent.setup();
    renderToolbar();

    await choose(user, "Seat filter", "Over seat cap");

    expect(push).toHaveBeenCalledWith("/admin/users?filter=overSeats");
  });

  it("keeps an unsubmitted search box value when a filter changes", async () => {
    const user = userEvent.setup();
    renderToolbar();
    await user.type(search(), "khoa");

    await choose(user, "Role", "Admin");

    // `push` reads the live `q` state, so a typed-but-not-submitted query rides along.
    expect(push).toHaveBeenCalledWith("/admin/users?q=khoa&role=admin");
  });
});
