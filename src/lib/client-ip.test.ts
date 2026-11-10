import { describe, expect, it } from "vitest";
import { clientIp } from "./client-ip";

describe("clientIp", () => {
  it("XFF giả ở đầu không đổi được IP khi có cf-connecting-ip", () => {
    const req = new Request("http://localhost", {
      headers: {
        "cf-connecting-ip": "203.0.113.10",
        "x-forwarded-for": "1.1.1.1, 10.0.0.1",
      },
    });
    expect(clientIp(req)).toBe("203.0.113.10");
  });

  it("không có cf ⇒ lấy phần tử cuối của x-forwarded-for", () => {
    const req = new Request("http://localhost", {
      headers: { "x-forwarded-for": "1.1.1.1, 10.0.0.1, 198.51.100.2" },
    });
    expect(clientIp(req)).toBe("198.51.100.2");
  });

  it("lấy IP duy nhất và trim khoảng trắng", () => {
    const req = new Request("http://localhost", {
      headers: { "x-forwarded-for": "  1.2.3.4  " },
    });
    expect(clientIp(req)).toBe("1.2.3.4");
  });

  it("trả 'anonymous' khi không có header x-forwarded-for hoặc rỗng", () => {
    const req1 = new Request("http://localhost");
    expect(clientIp(req1)).toBe("anonymous");

    const req2 = new Request("http://localhost", {
      headers: { "x-forwarded-for": "   " },
    });
    expect(clientIp(req2)).toBe("anonymous");
  });
});
