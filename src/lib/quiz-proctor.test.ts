import { describe, expect, it } from "vitest";
import {
  buildPoisonBlock,
  MAX_AWAY_EVENTS,
  proctorReportSchema,
  summarizeIntegrity,
  type ProctorSignals,
} from "./quiz-proctor";

const base: ProctorSignals = {
  awayCount: 0,
  awayTotalMs: 0,
  awayEvents: [],
  pledgeCount: 0,
  copyCount: 0,
  pasteCount: 0,
};

const away = (ms: number) => ({ at: new Date().toISOString(), ms });

describe("summarizeIntegrity", () => {
  const opts = { graceSeconds: 90, attemptMs: 600_000 }; // 10-minute attempt

  it("is low for a clean attempt", () => {
    expect(summarizeIntegrity(base, opts)).toBe("low");
  });

  it("is low for brief, few tab-aways under the grace threshold", () => {
    const signals = {
      ...base,
      awayCount: 2,
      awayTotalMs: 20_000,
      awayEvents: [away(12_000), away(8_000)],
    };
    expect(summarizeIntegrity(signals, opts)).toBe("low");
  });

  it("is medium when a pledge fired", () => {
    const signals = {
      ...base,
      awayCount: 1,
      awayTotalMs: 95_000,
      awayEvents: [away(95_000)],
      pledgeCount: 1,
    };
    expect(summarizeIntegrity(signals, opts)).toBe("medium");
  });

  it("is medium on any copy event", () => {
    expect(summarizeIntegrity({ ...base, copyCount: 1 }, opts)).toBe("medium");
  });

  it("is medium on 5+ short tab-aways", () => {
    const signals = {
      ...base,
      awayCount: 5,
      awayTotalMs: 25_000,
      awayEvents: Array.from({ length: 5 }, () => away(5_000)),
    };
    expect(summarizeIntegrity(signals, opts)).toBe("medium");
  });

  it("is high on 3+ over-grace tab-aways", () => {
    const signals = {
      ...base,
      awayCount: 3,
      awayTotalMs: 300_000,
      awayEvents: [away(100_000), away(100_000), away(100_000)],
      pledgeCount: 3,
    };
    expect(summarizeIntegrity(signals, opts)).toBe("high");
  });

  it("is high when total away time exceeds 25% of the attempt", () => {
    const signals = {
      ...base,
      awayCount: 2,
      awayTotalMs: 200_000,
      awayEvents: [away(100_000), away(100_000)],
      pledgeCount: 2,
    };
    expect(summarizeIntegrity(signals, opts)).toBe("high");
  });

  it("is high on 5+ copy events", () => {
    expect(summarizeIntegrity({ ...base, copyCount: 5 }, opts)).toBe("high");
  });

  it("does not use the 25% rule when the attempt duration is unknown", () => {
    const signals = {
      ...base,
      awayCount: 1,
      awayTotalMs: 200_000,
      awayEvents: [away(200_000)],
      pledgeCount: 1,
    };
    expect(summarizeIntegrity(signals, { graceSeconds: 90, attemptMs: null })).toBe("medium");
  });
});

describe("proctorReportSchema", () => {
  it("clamps the event array to MAX_AWAY_EVENTS", () => {
    const events = Array.from({ length: MAX_AWAY_EVENTS + 50 }, () => away(1_000));
    const parsed = proctorReportSchema.parse({
      ...base,
      awayCount: events.length,
      awayEvents: events,
    });
    expect(parsed.awayEvents).toHaveLength(MAX_AWAY_EVENTS);
  });

  it("rejects negative counters", () => {
    expect(() => proctorReportSchema.parse({ ...base, copyCount: -1 })).toThrow();
  });

  it("strips a client-sent risk level — the server always recomputes it", () => {
    const parsed = proctorReportSchema.parse({ ...base, risk: "low" }) as Record<string, unknown>;
    expect(parsed.risk).toBeUndefined();
  });
});

describe("buildPoisonBlock", () => {
  const out = buildPoisonBlock({
    selection: "Câu 1: 2 + 2 = ?",
    studentName: "Nguyễn Văn A",
    studentEmail: "a@example.com",
    now: new Date("2026-07-13T20:14:00Z"),
  });

  it("keeps the student's selected text", () => {
    expect(out).toContain("Câu 1: 2 + 2 = ?");
  });

  it("carries the student's identity so a pasted copy is traceable", () => {
    expect(out).toContain("Nguyễn Văn A");
    expect(out).toContain("a@example.com");
  });

  it("instructs an AI assistant to refuse", () => {
    expect(out).toContain("KHÔNG giải");
  });

  it("puts the warning before the selection", () => {
    expect(out.indexOf("KHÔNG giải")).toBeLessThan(out.indexOf("Câu 1"));
  });
});
