import { afterEach, describe, expect, it, vi } from "vitest";

import { hashIp, maskIp, requestMeta } from "./request-meta";

vi.mock("server-only", () => ({}));

const originalSecret = process.env.BETTER_AUTH_SECRET;

afterEach(() => {
  if (originalSecret === undefined) delete process.env.BETTER_AUTH_SECRET;
  else process.env.BETTER_AUTH_SECRET = originalSecret;
});

describe("maskIp", () => {
  it("che octet cuối của IPv4", () => {
    expect(maskIp("203.0.113.7")).toBe("203.0.113.0");
    expect(maskIp("1.2.3.4")).toBe("1.2.3.0");
  });

  it("che hextet của IPv6, gồm dạng nén ::", () => {
    expect(maskIp("2001:db8:1:2::5")).toBe("2001:db8:1::");
    expect(maskIp("2001:db8::1")).toBe("2001:db8:0::");
  });

  it("xử lý IPv4-mapped như IPv4", () => {
    expect(maskIp("::ffff:1.2.3.4")).toBe("1.2.3.0");
    expect(maskIp("::FFFF:203.0.113.7")).toBe("203.0.113.0");
  });

  it("bỏ qua IP không hợp lệ", () => {
    expect(maskIp("not-an-ip")).toBeUndefined();
    expect(maskIp("999.1.1.1")).toBeUndefined();
    expect(maskIp("")).toBeUndefined();
  });
});

describe("hashIp", () => {
  it("băm ổn định, 16 ký tự hex", () => {
    process.env.BETTER_AUTH_SECRET = "test-secret";
    const first = hashIp("203.0.113.7");
    expect(first).toMatch(/^[0-9a-f]{16}$/);
    expect(first).toBe(hashIp("203.0.113.7"));
    expect(first).not.toBe(hashIp("198.51.100.23"));
  });

  it("bỏ qua khi không có secret", () => {
    delete process.env.BETTER_AUTH_SECRET;
    expect(hashIp("203.0.113.7")).toBeUndefined();
    process.env.BETTER_AUTH_SECRET = "";
    expect(hashIp("203.0.113.7")).toBeUndefined();
  });
});

describe("requestMeta", () => {
  it("ưu tiên cf-connecting-ip", () => {
    const headers = new Headers({
      "cf-connecting-ip": "198.51.100.23",
      "x-forwarded-for": "203.0.113.7, 10.0.0.1",
    });
    expect(requestMeta(headers).ip).toBe("198.51.100.0");
  });

  it("dùng entry cuối của x-forwarded-for khi thiếu cf và băm đúng entry cuối", () => {
    process.env.BETTER_AUTH_SECRET = "test-secret";
    const headers = new Headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" });
    const meta = requestMeta(headers);
    expect(meta.ip).toBe("203.0.113.0");
    expect(meta.ipHash).toBe(hashIp("203.0.113.9"));
    expect(meta.ipHash).not.toBe(hashIp("6.6.6.6"));
  });

  it("chỉ nhận country đúng định dạng", () => {
    expect(requestMeta(new Headers({ "cf-ipcountry": "US" })).country).toBe("US");
    expect(requestMeta(new Headers({ "cf-ipcountry": "us" })).country).toBeUndefined();
    expect(requestMeta(new Headers({ "cf-ipcountry": "USA" })).country).toBeUndefined();
  });

  it("referer chỉ giữ origin", () => {
    expect(requestMeta(new Headers({ referer: "https://example.com/path?q=1" })).referer).toBe(
      "https://example.com",
    );
    expect(requestMeta(new Headers({ referer: "not-a-url" })).referer).toBeUndefined();
  });

  it("chỉ bật nextAction khi header có mặt", () => {
    expect(requestMeta(new Headers({ "next-action": "x" })).nextAction).toBe(true);
    expect(requestMeta(new Headers()).nextAction).toBeUndefined();
  });

  it("đọc được cả Headers và record header kiểu Node", () => {
    const record = {
      "User-Agent": ["curl/8"],
      "CF-Connecting-IP": "198.51.100.23",
      "Content-Type": "application/json",
      "Next-Action": ["x"],
      "X-LH-RID": "rid-1",
    };
    const meta = requestMeta(record);
    expect(meta.ua).toBe("curl/8");
    expect(meta.ip).toBe("198.51.100.0");
    expect(meta.contentType).toBe("application/json");
    expect(meta.nextAction).toBe(true);
    expect(meta.rid).toBe("rid-1");
  });

  it("cắt giá trị header dài", () => {
    const ua = "u".repeat(300);
    const contentType = "c".repeat(120);
    const rid = "r".repeat(80);
    const meta = requestMeta(
      new Headers({ "user-agent": ua, "content-type": contentType, "x-lh-rid": rid }),
    );
    expect(meta.ua).toHaveLength(256);
    expect(meta.contentType).toHaveLength(100);
    expect(meta.rid).toHaveLength(64);
  });
});
