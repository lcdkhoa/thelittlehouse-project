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

  it("che token trong path reset-password", () => {
    expect(redactUrl("/api/auth/reset-password/abc123?callbackURL=/x")).toBe(
      "/api/auth/reset-password/***?callbackURL=/x",
    );
    expect(redactUrl("/api/auth/reset-password/abc123")).toBe("/api/auth/reset-password/***");
    expect(redactUrl("/api/auth/reset-password/abc123/extra?callbackURL=/x")).toBe(
      "/api/auth/reset-password/***/extra?callbackURL=/x",
    );
  });

  it("che state ở OAuth callback", () => {
    expect(redactUrl("/api/auth/callback/google?code=c&state=s")).toBe(
      "/api/auth/callback/google?code=***&state=***",
    );
  });

  it("che token trong URL lồng ở tham số redirect", () => {
    const result = redactUrl("/login?next=%2Fcourses%2Fx%2Flearn%3Fshare%3DTOKEN123");
    expect(result).not.toContain("TOKEN123");
    expect(result).toContain("next=");
    expect(result).toContain("%2Fcourses%2Fx%2Flearn");
  });

  it("che token và callback URL lồng trong verify-email", () => {
    const result = redactUrl("/api/auth/verify-email?token=abc&callbackURL=%2Fc%3Fshare%3DS3CR3T");
    expect(result).not.toContain("abc");
    expect(result).not.toContain("S3CR3T");
  });

  it("che redirect value khi decode lỗi", () => {
    expect(redactUrl("/login?next=%E0%A4%A")).toBe("/login?next=***");
  });

  it("che chính xác tham số req của link-device", () => {
    expect(redactUrl("/link-device?req=R1D")).toBe("/link-device?req=***");
    expect(redactUrl("/link-device?REQ=R1D")).toBe("/link-device?REQ=***");
    expect(redactUrl("/x?request=1")).toBe("/x?request=1");
    expect(redactUrl("/x?Request=1")).toBe("/x?Request=1");
  });

  it("che request id trong path device-link", () => {
    expect(redactUrl("/api/device-link/R1D/approve")).toBe("/api/device-link/***/approve");
  });

  it("không đổi path không liên quan", () => {
    expect(redactUrl("/api/x/y")).toBe("/api/x/y");
  });

  it("vẫn che theo quy tắc chứa chuỗi trong query", () => {
    expect(redactUrl("/x?orderCode=LH1&page=1")).toBe("/x?orderCode=***&page=1");
  });
});

describe("maskEmails", () => {
  it("che phần tên của email", () => {
    expect(maskEmails("sent to khoa@gmail.com")).toBe("sent to k***@gmail.com");
    expect(maskEmails("a@b.vn")).toBe("a***@b.vn");
  });

  it("che email mã hoá URL với separator %40", () => {
    expect(maskEmails("x alice%40example.com y")).toBe("x a***%40example.com y");
  });

  it("redactUrl + maskEmails không để lộ email mã hoá hay token", () => {
    const redacted = maskEmails(redactUrl("/api/courses?email=alice%40example.com&token=abc"));
    expect(redacted).not.toContain("alice%40");
    expect(redacted).not.toContain("abc");
    expect(redacted).toContain("a***%40example.com");
  });
});

describe("redactFields", () => {
  it("che khoá nhạy cảm và mask email trong chuỗi", () => {
    expect(
      redactFields({ password: "x", cookie: "y", authorization: "z", note: "a@b.vn" }),
    ).toEqual({ password: "***", cookie: "***", authorization: "***", note: "a***@b.vn" });
  });

  it("giữ nguyên các khoá không nhạy cảm dù chứa từ khoá con", () => {
    expect(
      redactFields({
        orderCode: "LH123",
        statusCode: 500,
        errorCode: "E1",
        providerKey: "momo",
        token: "x",
        apiKey: "y",
        api_key: "z",
        "access-token": "w",
        code: "9",
      }),
    ).toEqual({
      orderCode: "LH123",
      statusCode: 500,
      errorCode: "E1",
      providerKey: "momo",
      token: "***",
      apiKey: "***",
      api_key: "***",
      "access-token": "***",
      code: "***",
    });
  });

  it("áp dụng quy tắc khớp chính xác cho field lồng nhau", () => {
    expect(redactFields({ meta: { orderCode: "LH1", password: "p" } })).toEqual({
      meta: { orderCode: "LH1", password: "***" },
    });
  });

  it("che trường theo từng từ: kiểm tra đầy đủ các ca nhạy cảm và không nhạy cảm", () => {
    const input = {
      // Sensitive
      resetToken: "val-1",
      newPassword: "val-2",
      webhookSecret: "val-3",
      verificationToken: "val-4",
      "x-api-key": "val-5",
      api_key: "val-6",
      apiKey: "val-7",
      clientSecret: "val-8",
      sessionCookie: "val-9",
      privateKey: "val-10",
      token: "val-11",
      code: "val-12",
      key: "val-13",
      password: "val-14",
      Authorization: "val-15",
      // Not sensitive
      orderCode: "LH100",
      statusCode: 200,
      errorCode: "NOT_FOUND",
      providerKey: "momo",
      provider: "vnpay",
      httpStatus: 200,
      durationMs: 450,
      amount: 150000,
    };

    expect(redactFields(input)).toEqual({
      resetToken: "***",
      newPassword: "***",
      webhookSecret: "***",
      verificationToken: "***",
      "x-api-key": "***",
      api_key: "***",
      apiKey: "***",
      clientSecret: "***",
      sessionCookie: "***",
      privateKey: "***",
      token: "***",
      code: "***",
      key: "***",
      password: "***",
      Authorization: "***",
      orderCode: "LH100",
      statusCode: 200,
      errorCode: "NOT_FOUND",
      providerKey: "momo",
      provider: "vnpay",
      httpStatus: 200,
      durationMs: 450,
      amount: 150000,
    });
  });

  it("không che ít hơn quy tắc khớp chính xác cũ", () => {
    const sensitive = {
      privatekey: "v",
      secretkey: "v",
      clientsecret: "v",
      sharetoken: "v",
      idtoken: "v",
      setcookie: "v",
      SECRETKEY: "v",
      accesstoken: "v",
      refreshtoken: "v",
      apikey: "v",
      token: "v",
      secret: "v",
      password: "v",
      passwd: "v",
      cookie: "v",
      authorization: "v",
      otp: "v",
      signature: "v",
      sig: "v",
      code: "v",
      key: "v",
      share: "v",
    };

    expect(redactFields(sensitive)).toEqual({
      privatekey: "***",
      secretkey: "***",
      clientsecret: "***",
      sharetoken: "***",
      idtoken: "***",
      setcookie: "***",
      SECRETKEY: "***",
      accesstoken: "***",
      refreshtoken: "***",
      apikey: "***",
      token: "***",
      secret: "***",
      password: "***",
      passwd: "***",
      cookie: "***",
      authorization: "***",
      otp: "***",
      signature: "***",
      sig: "***",
      code: "***",
      key: "***",
      share: "***",
    });

    expect(
      redactFields({ orderCode: "v", statusCode: "v", errorCode: "v", providerKey: "v" }),
    ).toEqual({
      orderCode: "v",
      statusCode: "v",
      errorCode: "v",
      providerKey: "v",
    });
  });
});

describe("truncate", () => {
  it("cắt chuỗi dài theo giới hạn", () => {
    expect(truncate("a".repeat(2000), LOG_LIMITS.msg).length).toBe(1024);
    expect(truncate("abc", 100)).toBe("abc");
  });
});
