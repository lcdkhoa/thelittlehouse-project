import { describe, expect, it } from "vitest";
import {
  COURSE_PAGE_SIZES,
  INBOX_PAGE_SIZE,
  clampPage,
  parseInboxFilter,
  parsePageSize,
  parsePositiveInt,
  pickDefaultInbox,
  sliceForPage,
} from "./classroom-pagination";

describe("parsePositiveInt", () => {
  it("falls back to 1 for missing, zero, negative, fractional-garbage or non-numeric input", () => {
    expect(parsePositiveInt(undefined)).toBe(1);
    expect(parsePositiveInt("")).toBe(1);
    expect(parsePositiveInt("0")).toBe(1);
    expect(parsePositiveInt("-3")).toBe(1);
    expect(parsePositiveInt("abc")).toBe(1);
  });
  it("reads a valid page number", () => {
    expect(parsePositiveInt("4")).toBe(4);
  });
});

describe("parsePageSize", () => {
  it("accepts only the offered sizes", () => {
    expect(parsePageSize("15")).toBe(15);
    expect(parsePageSize("30")).toBe(30);
  });
  it("falls back to the default for anything else (no arbitrary take from the URL)", () => {
    expect(parsePageSize(undefined)).toBe(COURSE_PAGE_SIZES[0]);
    expect(parsePageSize("9999")).toBe(COURSE_PAGE_SIZES[0]);
    expect(parsePageSize("-1")).toBe(COURSE_PAGE_SIZES[0]);
    expect(parsePageSize("x")).toBe(COURSE_PAGE_SIZES[0]);
  });
});

describe("clampPage", () => {
  it("keeps a page that exists", () => {
    expect(clampPage(2, 20, 8)).toBe(2);
  });
  it("pulls a page past the end back to the last page", () => {
    expect(clampPage(99, 20, 8)).toBe(3);
  });
  it("is 1 when there is nothing to page", () => {
    expect(clampPage(5, 0, 8)).toBe(1);
  });
  it("treats an exact multiple as a full last page, not an empty extra page", () => {
    expect(clampPage(3, 16, 8)).toBe(2);
  });
});

describe("sliceForPage", () => {
  const items = Array.from({ length: 10 }, (_, i) => i + 1);
  it("returns the requested window", () => {
    expect(sliceForPage(items, 2, 4)).toEqual([5, 6, 7, 8]);
  });
  it("returns a short last page", () => {
    expect(sliceForPage(items, 3, 4)).toEqual([9, 10]);
  });
  it("does not mutate the source", () => {
    sliceForPage(items, 1, 3);
    expect(items).toHaveLength(10);
  });
});

describe("parseInboxFilter", () => {
  it("maps the URL values to filters", () => {
    expect(parseInboxFilter("toGrade")).toBe("toGrade");
    expect(parseInboxFilter("returned")).toBe("returned");
    expect(parseInboxFilter("overdue")).toBe("overdue");
    expect(parseInboxFilter("integrity")).toBe("integrity");
  });
  it("is null for missing or unknown values so the caller picks the default", () => {
    expect(parseInboxFilter(undefined)).toBeNull();
    expect(parseInboxFilter("nope")).toBeNull();
  });
});

describe("pickDefaultInbox", () => {
  it("prefers to-grade, then integrity, then returned, then overdue", () => {
    expect(pickDefaultInbox({ toGrade: 1, integrity: 1, returned: 1, overdue: 1 })).toBe("toGrade");
    expect(pickDefaultInbox({ toGrade: 0, integrity: 1, returned: 1, overdue: 1 })).toBe(
      "integrity",
    );
    expect(pickDefaultInbox({ toGrade: 0, integrity: 0, returned: 1, overdue: 1 })).toBe(
      "returned",
    );
    expect(pickDefaultInbox({ toGrade: 0, integrity: 0, returned: 0, overdue: 4 })).toBe("overdue");
  });
  it("falls back to to-grade when everything is empty", () => {
    expect(pickDefaultInbox({ toGrade: 0, integrity: 0, returned: 0, overdue: 0 })).toBe("toGrade");
  });
});

describe("constants", () => {
  it("inbox pages hold 8 rows", () => {
    expect(INBOX_PAGE_SIZE).toBe(8);
  });
});
