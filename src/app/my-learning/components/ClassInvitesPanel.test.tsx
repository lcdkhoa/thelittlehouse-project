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
