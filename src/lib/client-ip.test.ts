import { describe, expect, it } from "vitest";
import { clientIp } from "./client-ip";

describe("clientIp", () => {
  it("lấy IP đầu tiên từ x-forwarded-for khi có nhiều IP phẩy phân cách", () => {
    const req = new Request("http://localhost", {
      headers: { "x-forwarded-for": "203.0.113.195, 10.0.0.1, 192.168.1.1" },
    });
    expect(clientIp(req)).toBe("203.0.113.195");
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
