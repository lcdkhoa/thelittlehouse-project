import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders as renderBase, userEvent } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import BroadcastForm from "./BroadcastForm";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh, back: vi.fn() }),
}));

/**
 * Spied rather than rendered: "tier 1 shows no toast" (spec §7.6) has to assert
 * that nothing was ever handed to the snackbar. Querying for the toast's text
 * only proves that ONE string is absent — and when that string has no code path
 * at all the assertion passes for free, which is how the previous version of
 * this test stayed green while proving nothing (D-321 / F3).
 */
const snackbar = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("@/contexts/SnackbarContext", async () => {
  const actual = await vi.importActual<typeof import("@/contexts/SnackbarContext")>(
    "@/contexts/SnackbarContext",
  );
  return { ...actual, useSnackbar: () => snackbar };
});

/** Stub POST /api/notifications. */
function mockSend(
  result:
    | {
        ok?: boolean;
        status?: number;
        success?: boolean;
        error?: string;
        fields?: Record<string, string>;
      }
    | "reject"
    | "bad-json",
) {
  const fetchMock = vi.fn(async () => {
    if (result === "reject") throw new Error("offline");
    if (result === "bad-json") {
      return {
        ok: false,
        status: 500,
        json: async () => {
          throw new Error("not json");
        },
      };
    }
    const { ok = true, status = ok ? 200 : 400, success = true, error, fields } = result;
    return { ok, status, json: async () => ({ success, error, fields }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderWithProviders(ui: ReactElement) {
  return renderBase(<SnackbarProvider>{ui}</SnackbarProvider>, { locale: "en" });
}

const field = {
  title: () => screen.getByLabelText("Title"),
  body: () => screen.getByLabelText("Message"),
  cta: () => screen.getByLabelText("Link"),
};
const sendBtn = () => screen.getByRole("button", { name: /Send broadcast/ });

/** The JSON body of the last POST. */
const sentBody = (fetchMock: ReturnType<typeof mockSend>) =>
  JSON.parse((fetchMock.mock.calls.at(-1)![1] as { body: string }).body);

async function compose(
  u: ReturnType<typeof userEvent.setup>,
  title = "Xin chào",
  body = "Nội dung",
) {
  await u.type(field.title(), title);
  await u.type(field.body(), body);
}

beforeEach(() => {
  vi.clearAllMocks();
  // crypto.randomUUID exists in modern Node, but pin it so the idempotency key
  // is assertable.
  vi.spyOn(crypto, "randomUUID").mockReturnValue("11111111-1111-4111-8111-111111111111");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("BroadcastForm — submit gating", () => {
  it("keeps submit available and paints empty required fields after submit", async () => {
    const u = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn());
    renderWithProviders(<BroadcastForm />);

    expect(sendBtn()).toBeEnabled();
    await u.click(sendBtn());
    expect(field.title()).toHaveAttribute("aria-invalid", "true");
    expect(field.body()).toHaveAttribute("aria-invalid", "true");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps submit available with a title but no message", async () => {
    const u = userEvent.setup();
    renderWithProviders(<BroadcastForm />);

    await u.type(field.title(), "Xin chào");

    expect(sendBtn()).toBeEnabled();
  });

  it("keeps submit available for a whitespace-only title so submit can explain the error", async () => {
    const u = userEvent.setup();
    renderWithProviders(<BroadcastForm />);

    await u.type(field.title(), "   ");
    await u.type(field.body(), "Nội dung");

    expect(sendBtn()).toBeEnabled();
  });

  it("enables sending once title and message are filled", async () => {
    const u = userEvent.setup();
    renderWithProviders(<BroadcastForm />);

    await compose(u);

    expect(sendBtn()).toBeEnabled();
  });
});

describe("BroadcastForm — CTA link validation", () => {
  it("accepts an empty link and shows the hint", () => {
    renderWithProviders(<BroadcastForm />);

    expect(screen.getByText("Internal path, e.g. /courses/your-course")).toBeInTheDocument();
  });

  it("shows an external-link error after submit without disabling submit", async () => {
    const u = userEvent.setup();
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.type(field.cta(), "https://evil.example.com");
    expect(
      screen.queryByText("Link must be an internal path starting with /"),
    ).not.toBeInTheDocument();
    expect(sendBtn()).toBeEnabled();
    await u.click(sendBtn());

    expect(screen.getByText("Link must be an internal path starting with /")).toBeInTheDocument();
    expect(sendBtn()).toBeEnabled();
  });

  it("revalidates a red CTA field while editing until the value is valid", async () => {
    const u = userEvent.setup();
    renderWithProviders(<BroadcastForm />);
    await compose(u);
    await u.type(field.cta(), "https://evil.example.com");
    await u.click(sendBtn());
    expect(screen.getByText("Link must be an internal path starting with /")).toBeInTheDocument();

    await u.type(field.cta(), "/still-external");
    expect(screen.getByText("Link must be an internal path starting with /")).toBeInTheDocument();

    await u.clear(field.cta());
    await u.type(field.cta(), "/courses/toan-6");
    expect(
      screen.queryByText("Link must be an internal path starting with /"),
    ).not.toBeInTheDocument();
  });

  it("keeps the CTA error while a protocol-relative link is typed into a red field", async () => {
    const u = userEvent.setup();
    renderWithProviders(<BroadcastForm />);
    await compose(u);
    await u.type(field.cta(), "https://x.test");
    await u.click(sendBtn());
    expect(screen.getByText("Link must be an internal path starting with /")).toBeInTheDocument();

    await u.clear(field.cta());
    await u.type(field.cta(), "//evil.example");
    expect(screen.getByText("Link must be an internal path starting with /")).toBeInTheDocument();

    await u.clear(field.cta());
    await u.type(field.cta(), "/courses/x");
    expect(
      screen.queryByText("Link must be an internal path starting with /"),
    ).not.toBeInTheDocument();
  });

  it("keeps a required field red while editing until it has non-whitespace content", async () => {
    const u = userEvent.setup();
    renderWithProviders(<BroadcastForm />);
    await compose(u);
    await u.clear(field.title());
    await u.click(sendBtn());

    await u.type(field.title(), "   ");
    expect(field.title()).toHaveAttribute("aria-invalid", "true");

    await u.type(field.title(), "Thông báo");
    expect(field.title()).toHaveAttribute("aria-invalid", "false");
  });

  it("accepts an internal path", async () => {
    const u = userEvent.setup();
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.type(field.cta(), "/courses/toan-6");

    expect(
      screen.queryByText("Link must be an internal path starting with /"),
    ).not.toBeInTheDocument();
    expect(sendBtn()).toBeEnabled();
  });

  it("rejects a protocol-relative link after submit and never posts it", async () => {
    const u = userEvent.setup();
    const fetchMock = mockSend({});
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.type(field.cta(), "//evil.example");
    await u.click(sendBtn());

    expect(screen.getByText("Link must be an internal path starting with /")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("BroadcastForm — sending", () => {
  it("posts the trimmed fields with an idempotency key, defaulting to MARKETING", async () => {
    const u = userEvent.setup();
    const fetchMock = mockSend({});
    renderWithProviders(<BroadcastForm />);
    await compose(u, "  Xin chào  ", "  Nội dung  ");

    await u.click(sendBtn());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(sentBody(fetchMock)).toEqual({
      type: "MARKETING",
      title: "Xin chào",
      body: "Nội dung",
      ctaUrl: undefined,
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
    });
  });

  it("disables Send and shows a spinner while the broadcast is in flight", async () => {
    const u = userEvent.setup();
    let resolveSend!: () => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolveSend = () =>
              resolve({ ok: true, status: 200, json: async () => ({ success: true }) });
          }),
      ),
    );
    renderWithProviders(<BroadcastForm />);
    await compose(u);
    await u.click(sendBtn());

    expect(sendBtn()).toBeDisabled();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveSend();
    await waitFor(() => expect(sendBtn()).not.toBeDisabled());
  });

  it("omits an empty ctaUrl rather than sending an empty string", async () => {
    const u = userEvent.setup();
    const fetchMock = mockSend({});
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.click(sendBtn());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(sentBody(fetchMock).ctaUrl).toBeUndefined();
  });

  it("sends the chosen SYSTEM type and the trimmed link", async () => {
    const u = userEvent.setup();
    const fetchMock = mockSend({});
    renderWithProviders(<BroadcastForm />);
    await compose(u);
    await u.type(field.cta(), "  /courses/toan-6  ");
    await u.click(screen.getByRole("radio", { name: /System/ }));

    await u.click(sendBtn());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(sentBody(fetchMock)).toMatchObject({ type: "SYSTEM", ctaUrl: "/courses/toan-6" });
  });

  it("type segmented control submits the chosen type", async () => {
    const u = userEvent.setup();
    const fetchMock = mockSend({});
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    expect(screen.getByRole("radiogroup", { name: "Type" })).toBeInTheDocument();
    const marketing = screen.getByRole("radio", { name: /Marketing/ });
    const system = screen.getByRole("radio", { name: /System/ });
    expect(marketing).toHaveAttribute("aria-checked", "true");
    expect(system).toHaveAttribute("aria-checked", "false");

    await u.click(system);
    expect(system).toHaveAttribute("aria-checked", "true");

    await u.click(sendBtn());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(sentBody(fetchMock)).toMatchObject({ type: "SYSTEM" });
  });

  it("confirms, clears the form and refreshes the list on success", async () => {
    const u = userEvent.setup();
    mockSend({});
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.click(sendBtn());

    expect(await screen.findByText("Broadcast sent.")).toBeInTheDocument();
    expect(field.title()).toHaveValue("");
    expect(field.body()).toHaveValue("");
    expect(refresh).toHaveBeenCalled();
  });
});

describe("BroadcastForm — failures", () => {
  it("shows a server field error under the matching input without a toast", async () => {
    const u = userEvent.setup();
    mockSend({
      ok: false,
      status: 400,
      success: false,
      error: "errors.validation",
      fields: { title: "errors.field.broadcastTitleRequired" },
    });
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.click(sendBtn());

    expect(await screen.findByText("Enter a title for the broadcast.")).toBeInTheDocument();
    expect(field.title()).toHaveAttribute("aria-invalid", "true");
    // Tier 1 is field-only: no toast (§7.6) and no duplicate form banner.
    expect(snackbar.error).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("surfaces the server's error and keeps the composed text", async () => {
    const u = userEvent.setup();
    mockSend({
      ok: false,
      status: 429,
      success: false,
      error: "Too many attempts, try again in 60s",
    });
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.click(sendBtn());

    expect(await screen.findByText("Too many attempts, try again in 60s")).toBeInTheDocument();
    expect(field.title()).toHaveValue("Xin chào");
    expect(refresh).not.toHaveBeenCalled();
  });

  // Spec §9b step 4 (D-321): an unusable token becomes THIS form's message.
  it("falls back to this form's message when the server sends no error text", async () => {
    const u = userEvent.setup();
    mockSend({ ok: false, success: false });
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.click(sendBtn());

    await waitFor(() =>
      expect(snackbar.error).toHaveBeenCalledWith("Could not send the broadcast."),
    );
  });

  it("handles a non-JSON error response without crashing", async () => {
    const u = userEvent.setup();
    mockSend("bad-json");
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.click(sendBtn());

    await waitFor(() =>
      expect(snackbar.error).toHaveBeenCalledWith("Could not send the broadcast."),
    );
  });

  // `errors.network` is a diagnosis, not a placeholder — it survives the
  // contextual fallback because it tells the user what to do.
  it("reports a network failure", async () => {
    const u = userEvent.setup();
    mockSend("reject");
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.click(sendBtn());

    await waitFor(() =>
      expect(snackbar.error).toHaveBeenCalledWith("Network error. Please try again."),
    );
  });

  it("re-enables the send button after a failure so it can be retried", async () => {
    const u = userEvent.setup();
    mockSend("reject");
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.click(sendBtn());

    await waitFor(() => expect(snackbar.error).toHaveBeenCalled());
    await waitFor(() => expect(sendBtn()).toBeEnabled());
  });
});

describe("BroadcastForm — banner placement and lifecycle", () => {
  /**
   * Reachable only because the Send button is no longer disabled on invalid
   * input: send once (form clears, green "Broadcast sent." shows), press Send
   * again on the now-empty form and the red boxes appear UNDER a banner still
   * claiming success.
   */
  it("drops the success banner when the next submit fails validation", async () => {
    const u = userEvent.setup();
    mockSend({});
    renderWithProviders(<BroadcastForm />);
    await compose(u);
    await u.click(sendBtn());
    expect(await screen.findByText("Broadcast sent.")).toBeInTheDocument();

    await u.click(sendBtn());

    expect(field.title()).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText("Broadcast sent.")).not.toBeInTheDocument();
  });

  /** Spec §2 — the form banner belongs at the TOP of the form, not above the button. */
  it("renders the error banner before the first field", async () => {
    const u = userEvent.setup();
    mockSend({ ok: false, status: 429, success: false, error: "Slow down" });
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.click(sendBtn());

    const banner = await screen.findByText("Slow down");
    const position = banner.compareDocumentPosition(field.title());
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  /**
   * Tier 1 scrolls to the first red field; tier 2 had nothing to scroll to, so
   * on a long page (plans/orders) the banner could sit off-screen — silent in
   * practice, which is what the epic invariant forbids.
   */
  it("scrolls the tier-2 banner into view when it appears", async () => {
    const scrollIntoView = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      const u = userEvent.setup();
      mockSend({ ok: false, status: 429, success: false, error: "Slow down" });
      renderWithProviders(<BroadcastForm />);
      await compose(u);

      await u.click(sendBtn());

      await screen.findByText("Slow down");
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });
});
