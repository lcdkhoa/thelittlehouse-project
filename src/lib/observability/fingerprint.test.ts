import { describe, expect, it } from "vitest";

import { errorFingerprint, firstAppFrame, normalizeMessage } from "./fingerprint";

const STACK_A = `Error: boom
    at buildOutline (src/lib/course-outline.ts:88:31)
    at handler (src/app/api/x/route.ts:10:5)`;

const STACK_B = `Error: boom
    at buildOutline (src/lib/course-outline.ts:91:12)
    at handler (src/app/api/x/route.ts:20:7)`;

describe("normalizeMessage", () => {
  it("chuẩn hoá id dài và số", () => {
    const a = normalizeMessage("User cm8x9k2l40000qz1abc not found at 42");
    const b = normalizeMessage("User cm9aa00bb0000zz9xyz not found at 7");
    expect(a).toBe(b);
  });

  it("chuỗi trong nháy thành dấu ba chấm", () => {
    expect(normalizeMessage('Failed "abc" here')).toContain('"…"');
    expect(normalizeMessage("Failed 'abc' here")).toContain('"…"');
  });

  it("uuid thành :id", () => {
    expect(normalizeMessage("id 123e4567-e89b-12d3-a456-426614174000 x")).toBe("id :id x");
  });

  it("thay số dính chữ", () => {
    expect(normalizeMessage("slow 4210ms")).toBe(normalizeMessage("slow 9999ms"));
    expect(normalizeMessage("R2 GetObject timeout after 10000ms")).toBe(
      normalizeMessage("R2 GetObject timeout after 5000ms"),
    );
  });
});

describe("firstAppFrame", () => {
  it("bỏ qua frame node_modules", () => {
    const stack = `Error: boom
    at fn (node_modules/next/dist/server.js:1:1)
    at buildOutline (src/lib/course-outline.ts:88:31)`;
    expect(firstAppFrame(stack)).toBe("src/lib/course-outline.ts:buildOutline");
  });

  it("chuẩn hoá stack Windows", () => {
    const stack = String.raw`Error: boom
    at buildOutline (C:\repo\src\lib\course-outline.ts:88:31)`;
    expect(firstAppFrame(stack)).toBe("src/lib/course-outline.ts:buildOutline");
  });

  it("trả null khi không có frame src/", () => {
    expect(firstAppFrame("Error: boom\n    at fn (node_modules/a/b.js:1:1)")).toBeNull();
    expect(firstAppFrame(undefined)).toBeNull();
  });
});

describe("errorFingerprint", () => {
  it("bỏ qua số dòng trong stack", () => {
    const a = errorFingerprint({
      source: "api",
      name: "Error",
      message: "boom",
      stack: STACK_A,
    });
    const b = errorFingerprint({
      source: "api",
      name: "Error",
      message: "boom",
      stack: STACK_B,
    });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
  });

  it("ổn định khi không có frame src/ và khác source thì khác hash", () => {
    const a = errorFingerprint({ source: "api", name: "Error", message: "boom" });
    const b = errorFingerprint({ source: "api", name: "Error", message: "boom" });
    const c = errorFingerprint({ source: "cron", name: "Error", message: "boom" });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
  });

  it("khác route khi không có frame src/ thì khác hash", () => {
    const a = errorFingerprint({ source: "api", name: "Error", message: "boom", route: "/api/a" });
    const b = errorFingerprint({ source: "api", name: "Error", message: "boom", route: "/api/b" });
    const c = errorFingerprint({ source: "api", name: "Error", message: "boom", route: "/api/a" });
    expect(a).not.toBe(b);
    expect(a).toBe(c);
  });
});
