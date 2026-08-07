import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ClassInviteBanner from "./ClassInviteBanner";

vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return { ...actual, useRouter: () => ({ refresh: vi.fn() }) };
});

beforeEach(() => {
  vi.clearAllMocks();
});

function renderBanner() {
  return renderWithProviders(
    <SnackbarProvider>
      <ClassInviteBanner courseId="c1" />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

describe("ClassInviteBanner", () => {
  it("renders nothing when there is no matching invite", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          data: [{ id: "i1", courseId: "other", classTitle: "X" }],
        }),
      }),
    );
    const { container } = renderBanner();
    await waitFor(() => expect(container.firstChild).toBeNull());
  });

  it("shows accept/decline when there is a pending invite for this course", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          data: [{ id: "i1", courseId: "c1", classTitle: "Kỳ 1" }],
        }),
      }),
    );
    renderBanner();
    expect(await screen.findByText(/Kỳ 1/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Accept/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Decline/i })).toBeInTheDocument();
  });

  it("on 403 accept shows plain full message with NO upgrade/pricing link", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: [{ id: "i1", courseId: "c1", classTitle: "Kỳ 1" }],
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: async () => ({ success: false, error: "CLASS_FULL" }),
      });
    vi.stubGlobal("fetch", fetchMock);

    renderBanner();
    await screen.findByRole("button", { name: /Accept/i });
    await user.click(screen.getByRole("button", { name: /Accept/i }));
    expect(await screen.findByText(/class is full/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /upgrade|pricing/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/\/upgrade|\/pricing/i)).not.toBeInTheDocument();
    // No FEATURE_LOCKED upsell button either
    expect(screen.queryByRole("button", { name: /upgrade/i })).not.toBeInTheDocument();
  });

  /**
   * D-323 — every 403 used to render the CLASS_FULL copy, because the handler
   * branched on the STATUS and never looked at the code. `acceptClassInvite`
   * throws four different 403s, so a learner holding someone else's invite was
   * told the class was full and had no way to work out what actually happened.
   */
  it.each([
    ["CLASS_INVITE_NOT_YOURS", /not sent to your account/i],
    ["CLASS_OPEN_IMMUTABLE", /self-study class cannot be joined/i],
    ["TEACHERS_CANNOT_ENROLL", /Teacher accounts do not enrol/i],
  ])("on 403 %s shows that reason, not the class-full copy", async (code, expected) => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            success: true,
            data: [{ id: "i1", courseId: "c1", classTitle: "Kỳ 1" }],
          }),
        })
        .mockResolvedValueOnce(Response.json({ success: false, error: code }, { status: 403 })),
    );

    renderBanner();
    await screen.findByRole("button", { name: /Accept/i });
    await user.click(screen.getByRole("button", { name: /Accept/i }));

    expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(screen.queryByText(/class is full/i)).not.toBeInTheDocument();
    // Still no upgrade path for a learner, whatever the reason (§5.3).
    expect(screen.queryByRole("button", { name: /upgrade/i })).not.toBeInTheDocument();
  });

  it("shows a spinner only on the Accept button while accepting, not on Decline", async () => {
    const user = userEvent.setup();
    let resolveAccept!: (v: unknown) => void;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: [{ id: "i1", courseId: "c1", classTitle: "Kỳ 1" }],
        }),
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveAccept = () => resolve({ ok: true, json: async () => ({ success: true }) });
          }),
      );
    vi.stubGlobal("fetch", fetchMock);

    renderBanner();
    await screen.findByRole("button", { name: /Accept/i });
    await user.click(screen.getByRole("button", { name: /Accept/i }));

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    // Decline is disabled (not spinning) while Accept is in flight, to avoid
    // racing two mutations against the same invite.
    expect(screen.getByRole("button", { name: /Decline/i })).toBeDisabled();
    resolveAccept(undefined);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });

  // D-347/D9: only the accept branch was covered. The mirror matters just as
  // much — a shared flag would have made Accept spin on a Decline click.
  it("shows a spinner only on the Decline button while declining, not on Accept", async () => {
    const user = userEvent.setup();
    let resolveDecline!: (v: unknown) => void;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: [{ id: "i1", courseId: "c1", classTitle: "Kỳ 1" }],
        }),
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveDecline = () => resolve({ ok: true, json: async () => ({ success: true }) });
          }),
      );
    vi.stubGlobal("fetch", fetchMock);

    renderBanner();
    await screen.findByRole("button", { name: /Decline/i });
    const accept = screen.getByRole("button", { name: /Accept/i });
    await user.click(screen.getByRole("button", { name: /Decline/i }));

    const spinner = screen.getByRole("progressbar");
    expect(screen.getByRole("button", { name: /Decline/i })).toContainElement(spinner);
    expect(accept).toBeDisabled();
    expect(accept.querySelector(".MuiCircularProgress-root")).toBeNull();
    resolveDecline(undefined);
  });

  it("shows the server's reason when declining fails, never a bare generic", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            success: true,
            data: [{ id: "i1", courseId: "c1", classTitle: "Kỳ 1" }],
          }),
        })
        .mockResolvedValueOnce(
          Response.json(
            { success: false, error: "CLASS_INVITE_ALREADY_ANSWERED" },
            { status: 409 },
          ),
        ),
    );

    renderBanner();
    await screen.findByRole("button", { name: /Decline/i });
    await user.click(screen.getByRole("button", { name: /Decline/i }));

    expect(await screen.findByText(/already been answered/i)).toBeInTheDocument();
  });
});
