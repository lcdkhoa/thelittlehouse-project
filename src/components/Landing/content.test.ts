import { describe, expect, it } from "vitest";
import { formatProof, formatSeatLine, LANDING_COPY, LANE_COLOR, LANES } from "./content";

const LOCALES = ["vi", "en"] as const;

function shape(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(shape);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, shape(v)]),
    );
  }
  return typeof value;
}

describe("LANDING_COPY (D-444 board)", () => {
  it("keeps both locales at exactly the same shape", () => {
    expect(shape(LANDING_COPY.vi)).toEqual(shape(LANDING_COPY.en));
  });

  it.each(LOCALES)("ships complete copy for %s without empty strings", (locale) => {
    const copy = LANDING_COPY[locale];
    expect(copy.shared.doors.trim()).not.toBe("");
    expect(copy.teacher.h1.trim()).not.toBe("");
    expect(copy.student.h1.trim()).not.toBe("");
    expect(copy.teacher.week).toHaveLength(4);
    expect(copy.student.week).toHaveLength(4);
  });

  it("says different things in each language", () => {
    expect(LANDING_COPY.vi.teacher.cta).not.toBe(LANDING_COPY.en.teacher.cta);
    expect(LANDING_COPY.vi.student.h1).not.toBe(LANDING_COPY.en.student.h1);
  });
});

describe("LANE_COLOR", () => {
  it("keeps teacher on primary and student on secondary", () => {
    expect(LANE_COLOR.teacher).toBe("primary");
    expect(LANE_COLOR.student).toBe("secondary");
  });

  it("covers every lane", () => {
    for (const lane of LANES) {
      expect(LANE_COLOR[lane]).toBeTruthy();
    }
  });
});

describe("formatProof", () => {
  it("replaces {n} with freeStudentCap and {subjects} with subjectCount", () => {
    const template = "Miễn phí cho {n} học sinh. Có {subjects} môn.";
    const stats = { subjectCount: 31, levelCount: 6, freeStudentCap: 15 };

    expect(formatProof(template, stats)).toBe("Miễn phí cho 15 học sinh. Có 31 môn.");
  });
});

describe("formatSeatLine", () => {
  it("replaces {used} and {cap}", () => {
    const template = "{used}/{cap} ghế đang dùng";

    expect(formatSeatLine(template, 12, 15)).toBe("12/15 ghế đang dùng");
  });
});
