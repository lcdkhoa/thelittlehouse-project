import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import OpenLearnersPanel from "./OpenLearnersPanel";

const openUpgrade = vi.fn();
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade }),
}));

const refresh = vi.fn();
vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return {
    ...actual,
    useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { admitted: ["u1", "u2"], skipped: [] } }),
    }),
  );
});

const learners = [
  { id: "u1", name: "Ann", email: "a@x.com", image: null },
  { id: "u2", name: "Bob", email: "b@x.com", image: null },
];

function renderPanel(props: Partial<Parameters<typeof OpenLearnersPanel>[0]> = {}) {
  return renderWithProviders(
    <SnackbarProvider>
      <OpenLearnersPanel classId="cls-m" learners={learners} seatsRemaining={5} {...props} />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

describe("OpenLearnersPanel", () => {
  it("renders nothing when classId is null", () => {
    const { container } = renderPanel({ classId: null });
    expect(container.firstChild).toBeNull();
  });

  it("shows empty state when there are no learners", () => {
    renderPanel({ learners: [] });
    expect(screen.getByText(/No self-paced learners/i)).toBeInTheDocument();
  });

  it("POSTs selected userIds on admit", async () => {
    const user = userEvent.setup();
    renderPanel();
    const checks = screen.getAllByRole("checkbox");
    // [0] = select all, [1]=Ann, [2]=Bob
    await user.click(checks[1]!);
    await user.click(checks[2]!);
    await user.click(screen.getByRole("button", { name: /Admit to class \(2\)/i }));
    expect(fetch).toHaveBeenCalledWith(
      "/api/classes/cls-m/members",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ userIds: ["u1", "u2"] }),
      }),
    );
  });

  it("shows upgrade CTA with limit when server returns FEATURE_LOCKED", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async () => ({
        success: false,
        code: "FEATURE_LOCKED",
        limit: 15,
        current: 15,
      }),
    } as Response);
    const user = userEvent.setup();
    renderPanel({ seatsRemaining: 0 });
    await user.click(screen.getAllByRole("checkbox")[1]!);
    await user.click(screen.getByRole("button", { name: /Admit to class/i }));
    expect(await screen.findByText(/15\/15/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Upgrade/i })).toBeInTheDocument();
  });
  // D-347/D5: admitting learners hits the network (seat checks, membership writes)
  // and the button only greyed out — no spinner. The count in the label stays put,
  // so a teacher on a slow link sees nothing change.
  it("spins the admit button while the request is in flight", async () => {
    let release!: () => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            release = () =>
              resolve({
                ok: true,
                status: 200,
                json: async () => ({ success: true, data: { admitted: ["u1"], skipped: [] } }),
              });
          }),
      ),
    );
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getAllByRole("checkbox")[1]!);
    const btn = screen.getByRole("button", { name: /Admit to class \(1\)/i });
    await user.click(btn);

    await waitFor(() => expect(btn.querySelector(".MuiCircularProgress-root")).not.toBeNull());
    expect(btn).toBeDisabled();
    release();
    await waitFor(() => expect(btn.querySelector(".MuiCircularProgress-root")).toBeNull());
  });
});

describe("OpenLearnersPanel embedded", () => {
  it("embedded drops the panel frame but keeps admit working", async () => {
    const user = userEvent.setup();
    renderPanel({ embedded: true });
    expect(screen.queryByText(/Self-paced learners \(2\)/)).not.toBeInTheDocument();
    await user.click(screen.getAllByRole("checkbox")[0]!); // "select all"
    await user.click(screen.getByRole("button", { name: /Admit to class \(2\)/i }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
  });

  it("not embedded still shows the framed title", () => {
    renderPanel();
    expect(screen.getByText(/Self-paced learners \(2\)/)).toBeInTheDocument();
  });

  it("embedded with no learners shows just the empty state, no frame title", () => {
    renderPanel({ embedded: true, learners: [] });
    expect(screen.getByText(/No self-paced learners/i)).toBeInTheDocument();
    expect(screen.queryByText(/Self-paced learners \(0\)/)).not.toBeInTheDocument();
  });
});
