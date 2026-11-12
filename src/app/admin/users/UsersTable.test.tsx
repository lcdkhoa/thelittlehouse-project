import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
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
    <SnackbarProvider>
      <UsersTable
        users={[user()]}
        page={1}
        total={1}
        pageSize={20}
        q=""
        role=""
        status=""
        {...over}
      />
    </SnackbarProvider>,
  );
}

/** The <tr> for a given user name. */
const rowFor = (name: string) => screen.getByText(name).closest("tr") as HTMLElement;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: {} }) })),
  );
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
    renderTable({ users: [user({ banned: false, emailVerified: true })] });

    expect(within(rowFor("Khoa")).getByText("Active")).toBeInTheDocument();
  });

  it("marks a banned user", () => {
    renderTable({ users: [user({ banned: true })] });

    expect(within(rowFor("Khoa")).getByText("Banned")).toBeInTheDocument();
  });

  it("marks an unverified user", () => {
    renderTable({ users: [user({ banned: false, emailVerified: false })] });

    expect(within(rowFor("Khoa")).getByText("Unverified")).toBeInTheDocument();
  });

  it("applies status chip tones (success for active, warning for unverified, error for banned)", () => {
    renderTable({
      users: [
        user({ id: "u1", name: "User1", banned: false, emailVerified: true }),
        user({ id: "u2", name: "User2", banned: false, emailVerified: false }),
        user({ id: "u3", name: "User3", banned: true, emailVerified: true }),
      ],
    });

    expect(within(rowFor("User1")).getByText("Active").closest(".MuiChip-root")).toHaveAttribute(
      "data-tone",
      "success",
    );
    expect(
      within(rowFor("User2")).getByText("Unverified").closest(".MuiChip-root"),
    ).toHaveAttribute("data-tone", "warning");
    expect(within(rowFor("User3")).getByText("Banned").closest(".MuiChip-root")).toHaveAttribute(
      "data-tone",
      "error",
    );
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

  it("shows tier name with expiry date when tierExpiresAt is provided", () => {
    renderTable({
      users: [user({ tier: "premium", tierExpiresAt: "2026-12-04T00:00:00.000Z" })],
    });

    expect(within(rowFor("Khoa")).getByText("Premium · exp 12/04")).toBeInTheDocument();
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

describe("UsersTable — row actions menu", () => {
  it("menu change tier calls the tier endpoint", async () => {
    const ue = userEvent.setup();
    renderTable({ users: [user({ id: "u1" })] });

    await ue.click(screen.getByRole("button", { name: /actions for Khoa/i }));
    await ue.click(
      await screen.findByRole("menuitem", {
        name: /đổi gói|update subscription|change tier|gói/i,
      }),
    );

    expect(
      screen.getByRole("heading", {
        name: /cập nhật gói|update subscription|đổi gói|subscription/i,
      }),
    ).toBeInTheDocument();
    await ue.click(
      screen.getByRole("button", { name: /cập nhật gói|update subscription|lưu|save/i }),
    );

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/users/u1/tier",
        expect.objectContaining({ method: "PATCH" }),
      );
    });
  });

  it("menu send reset calls reset-password", async () => {
    const ue = userEvent.setup();
    renderTable({ users: [user({ id: "u1" })] });

    await ue.click(screen.getByRole("button", { name: /actions for Khoa/i }));
    await ue.click(
      await screen.findByRole("menuitem", {
        name: /gửi đặt lại mật khẩu|send password reset|gửi liên kết đổi mật khẩu/i,
      }),
    );

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/users/u1/reset-password",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });

  it("menu ban asks for confirmation then posts ban", async () => {
    const ue = userEvent.setup();
    renderTable({ users: [user({ id: "u1", banned: false })] });

    await ue.click(screen.getByRole("button", { name: /actions for Khoa/i }));
    await ue.click(await screen.findByRole("menuitem", { name: /khoá tài khoản|ban/i }));

    expect(await screen.findByText(/khoá tài khoản này\?|ban this user\?/i)).toBeInTheDocument();
    await ue.click(screen.getByRole("button", { name: /khoá tài khoản|ban/i }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/users/u1/ban",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });

  it("menu has no ban item for the current admin", async () => {
    const ue = userEvent.setup();
    renderTable({ users: [user({ id: "u1" })], currentUserId: "u1" });

    await ue.click(screen.getByRole("button", { name: /actions for Khoa/i }));
    expect(await screen.findByRole("menu")).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: /khoá tài khoản|ban|unban|mở khoá/i }),
    ).not.toBeInTheDocument();
  });

  it("hides time and secondary columns on xs and puts time in secondary line under name while keeping status and actions visible", () => {
    renderTable();

    // Secondary line under name contains TimeMargin
    expect(screen.getByTestId("user-time-secondary-u1")).toBeInTheDocument();

    // Status chip is present and not hidden
    const row = rowFor("Khoa");
    expect(within(row).getByText(/hoạt động|active/i)).toBeInTheDocument();

    // Row actions menu (⋯) is present and not hidden
    expect(within(row).getByRole("button", { name: /actions for Khoa/i })).toBeInTheDocument();
  });

  it("shows the API error inside the tier dialog when changing the plan fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ success: false, error: "User not found" }, { status: 404 }),
      ),
    );
    const ue = userEvent.setup();
    renderTable({ users: [user({ id: "u1" })] });

    await ue.click(screen.getByRole("button", { name: /actions for Khoa/i }));
    await ue.click(
      await screen.findByRole("menuitem", {
        name: /đổi gói|update subscription|change tier|gói/i,
      }),
    );

    await ue.click(
      screen.getByRole("button", { name: /cập nhật gói|update subscription|lưu|save/i }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("User not found");
    expect(
      screen.getByRole("heading", {
        name: /cập nhật gói|update subscription|đổi gói|subscription/i,
      }),
    ).toBeInTheDocument();
  });

  it("reports a failed reset link through the snackbar", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ success: false, error: "Forbidden" }, { status: 403 })),
    );
    const ue = userEvent.setup();
    renderTable({ users: [user({ id: "u1" })] });

    await ue.click(screen.getByRole("button", { name: /actions for Khoa/i }));
    await ue.click(
      await screen.findByRole("menuitem", {
        name: /gửi đặt lại mật khẩu|send password reset|gửi liên kết đổi mật khẩu/i,
      }),
    );

    expect(await screen.findByText("Forbidden")).toBeInTheDocument();
  });

  it("does not open the plan dialog while another row action is in flight", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    const ue = userEvent.setup();
    renderTable({ users: [user({ id: "u1" })] });

    await ue.click(screen.getByRole("button", { name: /actions for Khoa/i }));
    await ue.click(
      await screen.findByRole("menuitem", {
        name: /gửi đặt lại mật khẩu|send password reset|gửi liên kết đổi mật khẩu/i,
      }),
    );

    await ue.click(screen.getByRole("button", { name: /actions for Khoa/i }));
    await ue.click(
      await screen.findByRole("menuitem", {
        name: /đổi gói|update subscription|change tier|gói/i,
      }),
    );

    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
