import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ClassInvitesPanel from "./ClassInvitesPanel";

const refreshMock = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: vi.fn(), replace: vi.fn() }),
}));

const INVITE = {
  id: "inv1",
  classTitle: "Morning class",
  courseTitle: "Algebra I",
  courseSlug: "algebra-i",
  classStatus: "ACTIVE",
};

function renderPanel() {
  return renderWithProviders(
    <SnackbarProvider>
      <ClassInvitesPanel />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

beforeEach(() => {
  refreshMock.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/class-invites") {
        return {
          ok: true,
          json: async () => ({ success: true, data: [INVITE] }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("ClassInvitesPanel", () => {
  it("renders nothing when there are no invites", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: true, data: [] }),
      })),
    );
    const { container } = renderPanel();
    await waitFor(() => {
      expect(container.firstChild).toBeNull();
    });
  });

  it("shows Accept and Decline when there is an invite", async () => {
    renderPanel();
    expect(await screen.findByRole("button", { name: "Accept" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Decline" })).toBeInTheDocument();
    expect(screen.getByText(/Morning class/)).toBeInTheDocument();
    expect(screen.getByText(/Algebra I/)).toBeInTheDocument();
  });

  it("shows plain full text on 403 and never links to pricing/upgrade", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/class-invites") {
          return {
            ok: true,
            json: async () => ({ success: true, data: [INVITE] }),
          };
        }
        if (String(url).includes("/accept") && init?.method === "POST") {
          return {
            ok: false,
            status: 403,
            json: async () => ({ success: false, error: "CLASS_FULL" }),
          };
        }
        return { ok: true, json: async () => ({ success: true, data: {} }) };
      }),
    );
    const { container } = renderPanel();
    await screen.findByRole("button", { name: "Accept" });
    await user.click(screen.getByRole("button", { name: "Accept" }));

    expect(
      await screen.findByText(
        "This class is full. Please contact your teacher — there is no upgrade path for learners.",
      ),
    ).toBeInTheDocument();
    expect(container.querySelector('a[href*="/pricing"], a[href*="/upgrade"]')).toBeNull();
  });

  /**
   * D-323 — the handler branched on the 403 STATUS, so all four 403s that
   * `acceptClassInvite` can throw printed the class-full copy.
   */
  it("on 403 CLASS_INVITE_NOT_YOURS states that reason, not class-full", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/class-invites") {
          return { ok: true, json: async () => ({ success: true, data: [INVITE] }) };
        }
        if (String(url).includes("/accept") && init?.method === "POST") {
          return Response.json(
            { success: false, error: "CLASS_INVITE_NOT_YOURS" },
            { status: 403 },
          );
        }
        return { ok: true, json: async () => ({ success: true, data: {} }) };
      }),
    );
    renderPanel();
    await screen.findByRole("button", { name: "Accept" });
    await user.click(screen.getByRole("button", { name: "Accept" }));

    expect(await screen.findByText(/not sent to your account/i)).toBeInTheDocument();
    expect(screen.queryByText(/class is full/i)).not.toBeInTheDocument();
  });

  /**
   * One shared error slot across a LIST is the obvious way to get this wrong:
   * failing on one invite must not paint an error under a different one.
   */
  it("shows the failure only on the row that was acted on", async () => {
    const user = userEvent.setup();
    const second = { ...INVITE, id: "inv2", classTitle: "Evening class" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/class-invites") {
          return { ok: true, json: async () => ({ success: true, data: [INVITE, second] }) };
        }
        if (String(url).includes("/inv2/accept") && init?.method === "POST") {
          return Response.json({ success: false, error: "CLASS_ALREADY_ENDED" }, { status: 409 });
        }
        return { ok: true, json: async () => ({ success: true, data: {} }) };
      }),
    );
    renderPanel();
    await screen.findByText(/Evening class/);
    // Second row's Accept button.
    await user.click(screen.getAllByRole("button", { name: "Accept" })[1]);

    const message = await screen.findByText(/class has ended/i);
    // Exactly one message, and it sits in the Evening row's stack — the title
    // and the error are siblings under the same alert body.
    expect(screen.getAllByText(/class has ended/i)).toHaveLength(1);
    expect(screen.getByText(/Evening class/).parentElement).toContainElement(message);
    expect(screen.getByText(/Morning class/).parentElement).not.toContainElement(message);
  });

  it("shows a spinner only on the Accept button while accepting, not on Decline", async () => {
    const user = userEvent.setup();
    let resolveAccept!: (v: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/class-invites") {
          return { ok: true, json: async () => ({ success: true, data: [INVITE] }) };
        }
        if (String(url).includes("/accept") && init?.method === "POST") {
          return new Promise((resolve) => {
            resolveAccept = () => resolve({ ok: true, json: async () => ({ success: true }) });
          });
        }
        return { ok: true, json: async () => ({ success: true, data: {} }) };
      }),
    );
    renderPanel();
    await screen.findByRole("button", { name: "Accept" });
    await user.click(screen.getByRole("button", { name: "Accept" }));

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Decline" })).toBeDisabled();
    resolveAccept(undefined);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });

  // D-347/D9: the mirror of the test above — only the accept branch was covered.
  it("shows a spinner only on the Decline button while declining, not on Accept", async () => {
    const user = userEvent.setup();
    let resolveDecline!: (v: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/class-invites") {
          return { ok: true, json: async () => ({ success: true, data: [INVITE] }) };
        }
        if (String(url).includes("/decline") && init?.method === "POST") {
          return new Promise((resolve) => {
            resolveDecline = () => resolve({ ok: true, json: async () => ({ success: true }) });
          });
        }
        return { ok: true, json: async () => ({ success: true, data: {} }) };
      }),
    );
    renderPanel();
    await screen.findByRole("button", { name: "Decline" });
    const accept = screen.getByRole("button", { name: "Accept" });
    await user.click(screen.getByRole("button", { name: "Decline" }));

    const spinner = screen.getByRole("progressbar");
    expect(screen.getByRole("button", { name: "Decline" })).toContainElement(spinner);
    expect(accept).toBeDisabled();
    expect(accept.querySelector(".MuiCircularProgress-root")).toBeNull();
    resolveDecline(undefined);
  });

  it("removes the row after a successful decline", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/class-invites") {
          return {
            ok: true,
            json: async () => ({ success: true, data: [INVITE] }),
          };
        }
        if (String(url).includes("/decline") && init?.method === "POST") {
          return {
            ok: true,
            status: 200,
            json: async () => ({ success: true, data: { declined: true } }),
          };
        }
        return { ok: true, json: async () => ({ success: true, data: {} }) };
      }),
    );
    const { container } = renderPanel();
    await screen.findByRole("button", { name: "Decline" });
    await user.click(screen.getByRole("button", { name: "Decline" }));

    await waitFor(() => {
      expect(container.firstChild).toBeNull();
    });
  });
});
