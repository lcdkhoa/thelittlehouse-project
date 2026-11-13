import { describe, expect, it } from "vitest";

import { LOG_LIMITS, maskEmails, redactFields, redactUrl, truncate } from "./redact";

describe("redactUrl", () => {
  it("che giá trị của khoá nhạy cảm trong query", () => {
    expect(redactUrl("/api/x?share=abc&page=2&accessToken=t1&code=9")).toBe(
      "/api/x?share=***&page=2&accessToken=***&code=***",
    );
  });

  it("giữ nguyên url không có query", () => {
    expect(redactUrl("/api/x/y")).toBe("/api/x/y");
    expect(redactUrl("/api/x/y?")).toBe("/api/x/y");
  });
});

describe("maskEmails", () => {
  it("che phần tên của email", () => {
    expect(maskEmails("sent to khoa@gmail.com")).toBe("sent to k***@gmail.com");
    expect(maskEmails("a@b.vn")).toBe("a***@b.vn");
  });
});

describe("redactFields", () => {
  it("che khoá nhạy cảm và mask email trong chuỗi", () => {
    expect(
      redactFields({ password: "x", cookie: "y", authorization: "z", note: "a@b.vn" }),
    ).toEqual({ password: "***", cookie: "***", authorization: "***", note: "a***@b.vn" });
  });
});

describe("truncate", () => {
  it("cắt chuỗi dài theo giới hạn", () => {
    expect(truncate("a".repeat(2000), LOG_LIMITS.msg).length).toBe(1024);
    expect(truncate("abc", 100)).toBe("abc");
  });
});
