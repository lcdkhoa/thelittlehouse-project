import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { consoleSendMock, resendSendMock, createConsoleProviderMock, createResendProviderMock } =
  vi.hoisted(() => {
    const consoleSendMock = vi.fn();
    const resendSendMock = vi.fn();
    return {
      consoleSendMock,
      resendSendMock,
      createConsoleProviderMock: vi.fn(() => ({ name: "console", send: consoleSendMock })),
      createResendProviderMock: vi.fn(() => ({ name: "resend", send: resendSendMock })),
    };
  });

vi.mock("./providers/console", () => ({ createConsoleProvider: createConsoleProviderMock }));
vi.mock("./providers/resend", () => ({ createResendProvider: createResendProviderMock }));

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV };
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("getEmailProvider / resolveProvider", () => {
  it("defaults to console outside production when EMAIL_PROVIDER is unset", async () => {
    process.env.NODE_ENV = "test";
    delete process.env.EMAIL_PROVIDER;
    const { getEmailProvider } = await import("./index");

    expect(getEmailProvider().name).toBe("console");
    expect(createConsoleProviderMock).toHaveBeenCalledOnce();
  });

  it("defaults to resend in production when EMAIL_PROVIDER is unset", async () => {
    process.env.NODE_ENV = "production";
    delete process.env.EMAIL_PROVIDER;
    const { getEmailProvider } = await import("./index");

    expect(getEmailProvider().name).toBe("resend");
    expect(createResendProviderMock).toHaveBeenCalledOnce();
  });

  it("honors an explicit EMAIL_PROVIDER=resend regardless of NODE_ENV", async () => {
    process.env.NODE_ENV = "test";
    process.env.EMAIL_PROVIDER = "resend";
    const { getEmailProvider } = await import("./index");

    expect(getEmailProvider().name).toBe("resend");
  });

  it("honors an explicit EMAIL_PROVIDER=console in production", async () => {
    process.env.NODE_ENV = "production";
    process.env.EMAIL_PROVIDER = "console";
    const { getEmailProvider } = await import("./index");

    expect(getEmailProvider().name).toBe("console");
  });

  it("is case-insensitive", async () => {
    process.env.NODE_ENV = "test";
    process.env.EMAIL_PROVIDER = "RESEND";
    const { getEmailProvider } = await import("./index");

    expect(getEmailProvider().name).toBe("resend");
  });

  it("falls back to console with a warning for an unknown provider", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    process.env.NODE_ENV = "test";
    process.env.EMAIL_PROVIDER = "smtp";
    const { getEmailProvider } = await import("./index");

    expect(getEmailProvider().name).toBe("console");
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Unknown EMAIL_PROVIDER="smtp"'));
    warnSpy.mockRestore();
  });

  it("caches the resolved provider across calls", async () => {
    process.env.NODE_ENV = "test";
    delete process.env.EMAIL_PROVIDER;
    const { getEmailProvider } = await import("./index");

    getEmailProvider();
    getEmailProvider();

    expect(createConsoleProviderMock).toHaveBeenCalledOnce();
  });
});

describe("sendEmail", () => {
  it("delegates to the resolved provider's send", async () => {
    process.env.NODE_ENV = "test";
    delete process.env.EMAIL_PROVIDER;
    const { sendEmail } = await import("./index");

    const message = { to: "a@b.com", subject: "s", html: "<p>x</p>" };
    await sendEmail(message);

    expect(consoleSendMock).toHaveBeenCalledWith(message);
  });

  it("delegates to the resend provider's send, not console's, when resolved to resend", async () => {
    process.env.NODE_ENV = "test";
    process.env.EMAIL_PROVIDER = "resend";
    const { sendEmail } = await import("./index");

    const message = { to: "a@b.com", subject: "s", html: "<p>x</p>" };
    await sendEmail(message);

    expect(resendSendMock).toHaveBeenCalledWith(message);
    expect(consoleSendMock).not.toHaveBeenCalled();
  });

  it("logs success event to app.log on send", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-email-test-"));
    process.env.LOG_DIR = tmpDir;
    try {
      process.env.NODE_ENV = "test";
      delete process.env.EMAIL_PROVIDER;
      const { sendEmail } = await import("./index");

      const message = { to: "khoa@example.com", subject: "Welcome", html: "<p>Hello</p>" };
      await sendEmail(message);

      const appLog = path.join(tmpDir, "app.log");
      expect(fs.existsSync(appLog)).toBe(true);
      const lines = fs.readFileSync(appLog, "utf8").trim().split("\n");
      const last = JSON.parse(lines.at(-1)!);
      expect(last.level).toBe("info");
      expect(last.source).toBe("email");
      expect(last.msg).toBe("sent");
      expect(last.fields.subject).toBe("Welcome");
      expect(last.fields.to).toBe("k***@example.com");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("reports error to error.log and rethrows when provider fails", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-email-test-"));
    process.env.LOG_DIR = tmpDir;
    try {
      process.env.NODE_ENV = "test";
      delete process.env.EMAIL_PROVIDER;
      consoleSendMock.mockRejectedValueOnce(new Error("provider network failure"));
      const { sendEmail } = await import("./index");

      const message = { to: "recipient@example.com", subject: "Failed", html: "<p>Err</p>" };
      await expect(sendEmail(message)).rejects.toThrow("provider network failure");

      const errorLog = path.join(tmpDir, "error.log");
      expect(fs.existsSync(errorLog)).toBe(true);
      const lines = fs.readFileSync(errorLog, "utf8").trim().split("\n");
      const last = JSON.parse(lines.at(-1)!);
      expect(last.level).toBe("error");
      expect(last.source).toBe("email");
      expect(last.msg).toBe("provider network failure");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
