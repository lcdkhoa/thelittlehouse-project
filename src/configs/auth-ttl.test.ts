import { describe, expect, it } from "vitest";

import { EMAIL_VERIFICATION_TTL_SEC, UNVERIFIED_TTL_HOURS } from "./auth-ttl";

describe("auth-ttl", () => {
  it("EMAIL_VERIFICATION_TTL_SEC bằng 3600 giây và là số nguyên giờ", () => {
    expect(EMAIL_VERIFICATION_TTL_SEC).toBe(3600);
    // Email xác thực in giá trị này theo giờ, nên phải chia hết cho 3600.
    expect(EMAIL_VERIFICATION_TTL_SEC % 3600).toBe(0);
  });

  it("UNVERIFIED_TTL_HOURS bằng 72 giờ và dài hơn thời hạn của link xác thực", () => {
    expect(UNVERIFIED_TTL_HOURS).toBe(72);
    // Tài khoản chưa xác thực không được xoá khi link còn hiệu lực.
    expect(UNVERIFIED_TTL_HOURS * 3600).toBeGreaterThan(EMAIL_VERIFICATION_TTL_SEC);
  });
});
