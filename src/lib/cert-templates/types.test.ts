import { describe, expect, it } from "vitest";
import { CERT_LABELS, formatCertDate } from "./types";

/**
 * Pure runtime values of the cert-template shared module: the localized label
 * table and the Intl-based date formatter. (The `DrawCtx` interface is
 * type-only and carries no runtime surface.)
 */

describe("CERT_LABELS", () => {
  it("exposes vi and en label sets with the same keys", () => {
    expect(Object.keys(CERT_LABELS.vi).sort()).toEqual(Object.keys(CERT_LABELS.en).sort());
    expect(CERT_LABELS.vi.heading).toBe("CHỨNG NHẬN HOÀN THÀNH");
    expect(CERT_LABELS.en.heading).toBe("CERTIFICATE OF COMPLETION");
    expect(CERT_LABELS.vi.idLabel).toBe("Mã chứng chỉ");
    expect(CERT_LABELS.en.idLabel).toBe("Credential ID");
  });
});

describe("formatCertDate", () => {
  // Noon UTC keeps the calendar day stable across the runner's timezone.
  const date = new Date("2026-01-15T12:00:00.000Z");

  it("formats English dates with a long month name", () => {
    const s = formatCertDate(date, "en");
    expect(s).toContain("January");
    expect(s).toContain("15");
    expect(s).toContain("2026");
  });

  it("formats Vietnamese dates with 'tháng'", () => {
    const s = formatCertDate(date, "vi");
    expect(s).toContain("tháng");
    expect(s).toContain("2026");
    expect(s).not.toBe(formatCertDate(date, "en"));
  });
});
