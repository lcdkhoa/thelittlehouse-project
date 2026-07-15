import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sendMock } = vi.hoisted(() => ({ sendMock: vi.fn() }));

vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(function ResendMock() {
    return { emails: { send: sendMock } };
  }),
}));

import { createResendProvider } from "./resend";

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV };
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("createResendProvider", () => {
  it("throws when RESEND_API_KEY is missing", () => {
    delete process.env.RESEND_API_KEY;
    process.env.EMAIL_FROM = "Team <no-reply@x.com>";
    expect(() => createResendProvider()).toThrow(/RESEND_API_KEY/);
  });

  it("throws when EMAIL_FROM is missing", () => {
    process.env.RESEND_API_KEY = "key";
    delete process.env.EMAIL_FROM;
    expect(() => createResendProvider()).toThrow(/EMAIL_FROM/);
  });

  it("is named resend and sends via the Resend SDK", async () => {
    process.env.RESEND_API_KEY = "key";
    process.env.EMAIL_FROM = "Team <no-reply@x.com>";
    sendMock.mockResolvedValue({ error: null });

    const provider = createResendProvider();
    expect(provider.name).toBe("resend");

    await provider.send({ to: "a@b.com", subject: "Hi", html: "<p>hi</p>", text: "hi" });

    expect(sendMock).toHaveBeenCalledWith({
      from: "Team <no-reply@x.com>",
      to: "a@b.com",
      subject: "Hi",
      html: "<p>hi</p>",
      text: "hi",
    });
  });

  it("defaults text to an empty string when absent", async () => {
    process.env.RESEND_API_KEY = "key";
    process.env.EMAIL_FROM = "Team <no-reply@x.com>";
    sendMock.mockResolvedValue({ error: null });

    const provider = createResendProvider();
    await provider.send({ to: "a@b.com", subject: "Hi", html: "<p>hi</p>" });

    expect(sendMock).toHaveBeenCalledWith(expect.objectContaining({ text: "" }));
  });

  it("throws when Resend returns an error", async () => {
    process.env.RESEND_API_KEY = "key";
    process.env.EMAIL_FROM = "Team <no-reply@x.com>";
    sendMock.mockResolvedValue({ error: { message: "invalid recipient" } });

    const provider = createResendProvider();
    await expect(
      provider.send({ to: "bad", subject: "Hi", html: "<p>hi</p>" }),
    ).rejects.toThrow("Resend send failed: invalid recipient");
  });
});
