import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ProctorSettings from "./ProctorSettings";

const flags = vi.hoisted(() => ({ proctorAllowed: true }));
vi.mock("@/contexts/EntitlementContext", () => ({
  useFeature: (key: string) => ({
    allowed: key === "quiz_proctoring" ? flags.proctorAllowed : true,
    requiredPlan: null,
  }),
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

/** Stub GET/PUT /api/courses/:id/proctor. */
function mockProctor(cfg: Record<string, unknown> | null, opts: { putOk?: boolean } = {}) {
  const { putOk = true } = opts;
  const fetchMock = vi.fn(async (_url: string, init?: { method?: string; body?: string }) => {
    if (init?.method === "PUT") return { ok: putOk, json: async () => ({ success: putOk }) };
    return { ok: true, json: async () => ({ success: true, data: cfg }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** The JSON body of the last PUT the component sent. */
function lastPutBody(fetchMock: ReturnType<typeof mockProctor>) {
  const put = fetchMock.mock.calls.filter((c) => c[1]?.method === "PUT").at(-1);
  return JSON.parse(put![1]!.body as string);
}

const render = (courseId = "c1") =>
  renderWithProviders(withSnackbar(<ProctorSettings courseId={courseId} />));

beforeEach(() => {
  vi.clearAllMocks();
  flags.proctorAllowed = true;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ProctorSettings — loading", () => {
  it("shows a spinner until the config arrives", () => {
    mockProctor(null);

    render();

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("fetches the config for its own course", async () => {
    const fetchMock = mockProctor(null);

    render("course-42");

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/courses/course-42/proctor"));
  });

  it("still renders the form when the GET fails", async () => {
    // A failed load must not strand the teacher on a spinner forever.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );

    render();

    expect(await screen.findByText("Quiz proctoring")).toBeInTheDocument();
  });

  it("falls back to defaults for fields the server omits", async () => {
    mockProctor({ enabled: true });

    render();

    expect(await screen.findByLabelText("Allowed time away (seconds)")).toHaveValue(90);
    expect(screen.getByLabelText("Pledge sentence")).toHaveValue("Đã hiểu và không vi phạm");
  });
});

describe("ProctorSettings — entitled teacher", () => {
  it("always warns that proctoring is a deterrent, not prevention", async () => {
    mockProctor({ enabled: false });

    render();

    expect(await screen.findByText(/does not prevent it/)).toBeInTheDocument();
  });

  it("hides the detail fields while proctoring is off", async () => {
    mockProctor({ enabled: false });

    render();

    await screen.findByText("Quiz proctoring");
    expect(screen.queryByLabelText("Pledge sentence")).not.toBeInTheDocument();
  });

  it("reveals the grace + pledge fields once enabled", async () => {
    const user = userEvent.setup();
    mockProctor({ enabled: false });
    render();
    await screen.findByText("Quiz proctoring");

    // MUI Switch has role="switch", not "checkbox".
    await user.click(screen.getByRole("switch"));

    expect(screen.getByLabelText("Allowed time away (seconds)")).toBeInTheDocument();
    expect(screen.getByLabelText("Pledge sentence")).toBeInTheDocument();
  });

  it("saves the edited grace and pledge", async () => {
    const user = userEvent.setup();
    const fetchMock = mockProctor({ enabled: true, awayGraceSeconds: 90, pledgeText: "Cũ" });
    render();
    await screen.findByLabelText("Pledge sentence");

    const grace = screen.getByLabelText("Allowed time away (seconds)");
    await user.clear(grace);
    await user.type(grace, "30");
    const pledge = screen.getByLabelText("Pledge sentence");
    await user.clear(pledge);
    await user.type(pledge, "Tôi cam kết");
    await user.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() =>
      expect(lastPutBody(fetchMock)).toMatchObject({
        enabled: true,
        awayGraceSeconds: 30,
        pledgeText: "Tôi cam kết",
      }),
    );
  });

  it("confirms a successful save", async () => {
    const user = userEvent.setup();
    mockProctor({ enabled: true });
    render();
    await screen.findByText("Quiz proctoring");

    await user.click(screen.getByRole("button", { name: "Save settings" }));

    expect(await screen.findByText("Proctoring settings saved")).toBeInTheDocument();
  });

  it("shows a spinner on Save settings while the PUT is in flight", async () => {
    const user = userEvent.setup();
    let resolvePut!: (v: unknown) => void;
    const fetchMock = vi.fn(async (_url: string, init?: { method?: string; body?: string }) => {
      if (init?.method === "PUT") {
        return new Promise((resolve) => {
          resolvePut = () => resolve({ ok: true, json: async () => ({ success: true }) });
        });
      }
      return { ok: true, json: async () => ({ success: true, data: { enabled: true } }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    render();
    await screen.findByText("Quiz proctoring");

    await user.click(screen.getByRole("button", { name: "Save settings" }));

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolvePut(undefined);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });

  it("reports a failed save instead of pretending it worked", async () => {
    const user = userEvent.setup();
    mockProctor({ enabled: true }, { putOk: false });
    render();
    await screen.findByText("Quiz proctoring");

    await user.click(screen.getByRole("button", { name: "Save settings" }));

    expect(await screen.findByText("Could not save settings")).toBeInTheDocument();
  });

  /**
   * Both boxes are real inputs backed by `proctorConfigSchema`, so a value out
   * of range is a TIER-1 error: it belongs on the box the teacher must fix, not
   * in a toast that says only "Could not save settings" and then disappears.
   */
  describe("field errors (tier 1)", () => {
    const grace = () => screen.getByLabelText(/Allowed time away/i);
    const pledge = () => screen.getByLabelText(/Pledge sentence/i);
    const save = () => screen.getByRole("button", { name: "Save settings" });

    /** Render with proctoring already on, so both detail boxes are present. */
    async function ready() {
      render();
      await screen.findByLabelText("Pledge sentence");
    }

    it("paints the grace box when the server rejects the value", async () => {
      const user = userEvent.setup();
      vi.stubGlobal(
        "fetch",
        vi.fn(async (_url: string, init?: { method?: string }) =>
          init?.method === "PUT"
            ? Response.json(
                {
                  success: false,
                  error: "errors.validation",
                  fields: { awayGraceSeconds: "errors.field.graceRange" },
                },
                { status: 400 },
              )
            : Response.json({ success: true, data: { enabled: true } }),
        ),
      );
      render();
      await screen.findByText("Quiz proctoring");

      await user.click(save());

      expect(
        await screen.findByText("Grace period must be between 5 and 600 seconds."),
      ).toBeInTheDocument();
      await waitFor(() => expect(grace()).toHaveAttribute("aria-invalid", "true"));
      expect(grace()).toHaveAttribute("aria-describedby");
    });

    /**
     * A `type="number"` box reports "" once cleared, and `Number("")` is 0 —
     * which used to sail past the client and get rejected by the server's
     * `min(5)` as an opaque toast.
     */
    it("refuses to submit an emptied grace box and says which box is wrong", async () => {
      const user = userEvent.setup();
      mockProctor({ enabled: true });
      await ready();
      await user.clear(grace());
      await user.click(save());

      expect(
        await screen.findByText("Grace period must be between 5 and 600 seconds."),
      ).toBeInTheDocument();
      const puts = vi
        .mocked(fetch)
        .mock.calls.filter((c) => (c[1] as { method?: string })?.method === "PUT");
      expect(puts).toHaveLength(0);
    });

    it("flags a too-short pledge locally and clears it once it is long enough", async () => {
      const user = userEvent.setup();
      mockProctor({ enabled: true, pledgeText: "I promise" });
      await ready();
      await user.clear(pledge());
      await user.type(pledge(), "ok");
      await user.click(save());

      expect(await screen.findByText("The pledge needs 4–120 characters.")).toBeInTheDocument();

      await user.type(pledge(), "ay then");
      await waitFor(() =>
        expect(screen.queryByText("The pledge needs 4–120 characters.")).not.toBeInTheDocument(),
      );
    });

    it("keeps the save button pressable while a box is invalid", async () => {
      const user = userEvent.setup();
      mockProctor({ enabled: true });
      await ready();
      await user.clear(grace());
      await user.click(save());

      await screen.findByText("Grace period must be between 5 and 600 seconds.");
      expect(save()).toBeEnabled();
    });
  });
});

/**
 * D-182's key rule: the disable path is never gated. A downgraded owner whose
 * course is still proctored must always be able to turn it off, or the course is
 * stranded in a proctored state forever.
 */
describe("ProctorSettings — not entitled", () => {
  it("shows the upsell when the course is not proctored", async () => {
    flags.proctorAllowed = false;
    mockProctor({ enabled: false });

    render();

    expect(await screen.findByText("Upgrade to proctor quizzes")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/pricing");
  });

  it("offers no way to enable proctoring from the locked state", async () => {
    flags.proctorAllowed = false;
    mockProctor({ enabled: false });

    render();

    await screen.findByText("Upgrade to proctor quizzes");
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save settings" })).not.toBeInTheDocument();
  });

  it("offers a turn-off escape hatch when the course is still proctored", async () => {
    flags.proctorAllowed = false;
    mockProctor({ enabled: true });

    render();

    expect(await screen.findByText("Your plan no longer includes proctoring")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Turn off proctoring" })).toBeEnabled();
  });

  it("PUTs enabled:false when the downgraded owner turns proctoring off", async () => {
    const user = userEvent.setup();
    flags.proctorAllowed = false;
    const fetchMock = mockProctor({ enabled: true, awayGraceSeconds: 45, pledgeText: "Cam kết" });
    render();
    await screen.findByText("Your plan no longer includes proctoring");

    await user.click(screen.getByRole("button", { name: "Turn off proctoring" }));

    await waitFor(() => expect(lastPutBody(fetchMock)).toMatchObject({ enabled: false }));
  });

  it("falls back to the upsell once proctoring is turned off", async () => {
    const user = userEvent.setup();
    flags.proctorAllowed = false;
    mockProctor({ enabled: true });
    render();
    await screen.findByText("Your plan no longer includes proctoring");

    await user.click(screen.getByRole("button", { name: "Turn off proctoring" }));

    expect(await screen.findByText("Upgrade to proctor quizzes")).toBeInTheDocument();
  });

  it("shows a spinner on the turn-off button while the request is in flight", async () => {
    const user = userEvent.setup();
    flags.proctorAllowed = false;
    let resolvePut!: (v: unknown) => void;
    const fetchMock = vi.fn(async (_url: string, init?: { method?: string; body?: string }) => {
      if (init?.method === "PUT") {
        return new Promise((resolve) => {
          resolvePut = () => resolve({ ok: true, json: async () => ({ success: true }) });
        });
      }
      return { ok: true, json: async () => ({ success: true, data: { enabled: true } }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    render();
    await screen.findByText("Your plan no longer includes proctoring");

    await user.click(screen.getByRole("button", { name: "Turn off proctoring" }));

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolvePut(undefined);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });

  it("keeps the escape hatch when the turn-off request fails", async () => {
    const user = userEvent.setup();
    flags.proctorAllowed = false;
    mockProctor({ enabled: true }, { putOk: false });
    render();
    await screen.findByText("Your plan no longer includes proctoring");

    await user.click(screen.getByRole("button", { name: "Turn off proctoring" }));

    expect(await screen.findByText("Could not save settings")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Turn off proctoring" })).toBeInTheDocument();
  });
});
