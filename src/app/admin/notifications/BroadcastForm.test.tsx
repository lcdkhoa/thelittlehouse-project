import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders, userEvent } from "../../../../test/render";
import BroadcastForm from "./BroadcastForm";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh, back: vi.fn() }),
}));

/** Stub POST /api/notifications. */
function mockSend(
  result: { ok?: boolean; success?: boolean; error?: string } | "reject" | "bad-json",
) {
  const fetchMock = vi.fn(async () => {
    if (result === "reject") throw new Error("offline");
    if (result === "bad-json") {
      return {
        ok: false,
        json: async () => {
          throw new Error("not json");
        },
      };
    }
    const { ok = true, success = true, error } = result;
    return { ok, json: async () => ({ success, error }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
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
  it("blocks sending an empty broadcast", () => {
    renderWithProviders(<BroadcastForm />);

    expect(sendBtn()).toBeDisabled();
  });

  it("blocks sending with a title but no message", async () => {
    const u = userEvent.setup();
    renderWithProviders(<BroadcastForm />);

    await u.type(field.title(), "Xin chào");

    expect(sendBtn()).toBeDisabled();
  });

  it("blocks a whitespace-only title", async () => {
    const u = userEvent.setup();
    renderWithProviders(<BroadcastForm />);

    await u.type(field.title(), "   ");
    await u.type(field.body(), "Nội dung");

    expect(sendBtn()).toBeDisabled();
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

  it("rejects an external URL inline and blocks sending", async () => {
    const u = userEvent.setup();
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.type(field.cta(), "https://evil.example.com");

    expect(screen.getByText("Link must be an internal path starting with /")).toBeInTheDocument();
    expect(sendBtn()).toBeDisabled();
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
    await u.click(screen.getByLabelText("Type"));
    await u.click(screen.getByRole("option", { name: "System" }));

    await u.click(sendBtn());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(sentBody(fetchMock)).toMatchObject({ type: "SYSTEM", ctaUrl: "/courses/toan-6" });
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
  it("surfaces the server's error and keeps the composed text", async () => {
    const u = userEvent.setup();
    mockSend({ ok: false, success: false, error: "Rate limited" });
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.click(sendBtn());

    expect(await screen.findByText("Rate limited")).toBeInTheDocument();
    expect(field.title()).toHaveValue("Xin chào");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("falls back to a generic message when the server sends no error text", async () => {
    const u = userEvent.setup();
    mockSend({ ok: false, success: false });
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.click(sendBtn());

    expect(await screen.findByText("Could not send the broadcast.")).toBeInTheDocument();
  });

  it("handles a non-JSON error response without crashing", async () => {
    const u = userEvent.setup();
    mockSend("bad-json");
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.click(sendBtn());

    expect(await screen.findByText("Could not send the broadcast.")).toBeInTheDocument();
  });

  it("reports a network failure", async () => {
    const u = userEvent.setup();
    mockSend("reject");
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.click(sendBtn());

    expect(await screen.findByText("Could not send the broadcast.")).toBeInTheDocument();
  });

  it("re-enables the send button after a failure so it can be retried", async () => {
    const u = userEvent.setup();
    mockSend("reject");
    renderWithProviders(<BroadcastForm />);
    await compose(u);

    await u.click(sendBtn());

    expect(await screen.findByText("Could not send the broadcast.")).toBeInTheDocument();
    await waitFor(() => expect(sendBtn()).toBeEnabled());
  });
});
