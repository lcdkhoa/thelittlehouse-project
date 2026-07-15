import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createConsoleProvider } from "./console";

describe("createConsoleProvider", () => {
  let infoSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
  });

  afterEach(() => {
    infoSpy.mockRestore();
  });

  it("is named console", () => {
    expect(createConsoleProvider().name).toBe("console");
  });

  it("prints the message and extracts links from text", async () => {
    const provider = createConsoleProvider();
    await provider.send({
      to: "a@b.com",
      subject: "Verify",
      html: "<p>ignored when text present</p>",
      text: "Click https://example.com/verify?token=abc to continue",
    });

    const printed = infoSpy.mock.calls[0][0] as string;
    expect(printed).toContain("To:      a@b.com");
    expect(printed).toContain("Subject: Verify");
    expect(printed).toContain("https://example.com/verify?token=abc");
  });

  it("falls back to extracting links from html when text is absent", async () => {
    const provider = createConsoleProvider();
    await provider.send({
      to: "a@b.com",
      subject: "s",
      html: '<a href="https://example.com/reset">reset</a>',
    });

    const printed = infoSpy.mock.calls[0][0] as string;
    expect(printed).toContain("https://example.com/reset");
  });

  it("dedupes repeated links", async () => {
    const provider = createConsoleProvider();
    await provider.send({
      to: "a@b.com",
      subject: "s",
      html: "x",
      text: "https://example.com/x and again https://example.com/x",
    });

    const printed = infoSpy.mock.calls[0][0] as string;
    const occurrences = printed.split("https://example.com/x").length - 1;
    expect(occurrences).toBe(1);
  });

  it("reports no links found when body has none", async () => {
    const provider = createConsoleProvider();
    await provider.send({ to: "a@b.com", subject: "s", html: "no urls here", text: "plain" });

    const printed = infoSpy.mock.calls[0][0] as string;
    expect(printed).toContain("(no links found)");
  });
});
