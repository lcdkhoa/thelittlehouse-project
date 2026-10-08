import { describe, expect, it } from "vitest";
import {
  BEHIND_PERCENT,
  isBehind,
  lessonFilterFromQuery,
  rosterFilterFromQuery,
} from "./classroom-filters";

describe("isBehind", () => {
  it("is true strictly below the threshold", () => {
    expect(BEHIND_PERCENT).toBe(40);
    expect(isBehind(39)).toBe(true);
    expect(isBehind(0)).toBe(true);
  });
  it("is false at and above the threshold", () => {
    expect(isBehind(40)).toBe(false);
    expect(isBehind(100)).toBe(false);
  });
});

describe("rosterFilterFromQuery", () => {
  it("maps the two known values", () => {
    expect(rosterFilterFromQuery("behind")).toBe("behind");
    expect(rosterFilterFromQuery("missing")).toBe("hasMissing");
  });
  it("ignores unknown, empty, differently-cased and prototype keys", () => {
    for (const raw of [undefined, "", "BEHIND", "nope", "constructor", "__proto__", "toString"]) {
      expect(rosterFilterFromQuery(raw)).toBeUndefined();
    }
  });
});

describe("lessonFilterFromQuery", () => {
  it("maps need-grading and ignores everything else", () => {
    expect(lessonFilterFromQuery("need-grading")).toBe("needGrading");
    for (const raw of [undefined, "", "needGrading", "constructor", "__proto__"]) {
      expect(lessonFilterFromQuery(raw)).toBeUndefined();
    }
  });
});
