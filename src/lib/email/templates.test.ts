import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getBrand } from "@/brands/registry";
import type { BrandConfig } from "@/brands/types";
import {
  accountExistsEmail,
  adminOrderAutoActivatedEmail,
  adminOrderNotificationEmail,
  certRevokeRequestEmail,
  errorBulletinEmail,
  healthIncidentEmail,
  loginWarningEmail,
  magicLinkEmail,
  resetPasswordEmail,
  subscriptionExpiryEmail,
  verificationEmail,
} from "./templates";

/**
 * Unit tests for the transactional email template builders. Pure functions that
 * return an {@link EmailMessage} (`{ to, subject, html, text }`) — we assert on
 * stable, semantically-meaningful fragments (recipient, urls, brand accents,
 * localized copy, escaping) and on the difference between branches.
 */

const DEFAULT_BRAND = getBrand(); // "Ngôi Nhà Nhỏ"

/**
 * A per-request brand that is NOT the default, used to prove the templates read
 * the brand they are handed instead of hardcoding the owner's.
 *
 * Built here rather than pulled from the registry on purpose: until D-378 this
 * was `getBrand("hoc-vui")`, and the moment that brand was removed `getBrand`
 * would have quietly returned the DEFAULT brand — every assertion below would
 * then be comparing the default against itself and could never fail again.
 * A fixture keeps the branch genuinely covered no matter what ships.
 */
const HOC_VUI: BrandConfig = {
  ...DEFAULT_BRAND,
  email: { name: "Thương Hiệu Khác" },
  ramps: {
    ...DEFAULT_BRAND.ramps,
    primary: { ...DEFAULT_BRAND.ramps.primary, 600: "#123456" },
  },
};

// A brand whose name contains "&": the subject/plain-text copy must stay raw while
// every HTML interpolation is escaped (no `&amp;` in the subject).
const AMPERSAND_BRAND: BrandConfig = {
  ...DEFAULT_BRAND,
  email: { name: "A & B" },
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("verificationEmail", () => {
  const url = "https://app.example.com/verify?token=abc123";
  const baseOpts = { expiresInHours: 1, unverifiedTtlHours: 72, origin: "https://example.com" };

  it("defaults to Vietnamese copy and the owner brand", () => {
    const msg = verificationEmail("user@example.com", url, "vi", DEFAULT_BRAND, baseOpts);
    expect(msg.to).toBe("user@example.com");
    expect(msg.subject).toBe(`${DEFAULT_BRAND.email.name} — Xác minh email`);
    expect(msg.subject).toContain("Xác minh email");
    // HTML carries the heading, CTA label, url and the brand wordmark + accent.
    expect(msg.html).toContain("Xác minh email của bạn");
    expect(msg.html).toContain("Xác minh email"); // CTA label
    expect(msg.html).toContain(url);
    expect(msg.html).toContain(DEFAULT_BRAND.email.name);
    expect(msg.html).toContain(DEFAULT_BRAND.ramps.primary[600]);
    // Fallback link block + a rendered CTA button (anchor href).
    expect(msg.html).toContain("sao chép và dán liên kết");
    expect(msg.html).toContain(`href="${url}"`);
    // The new sign-up context and safety boxes are present.
    expect(msg.html).toContain("Không phải bạn đăng ký?");
    expect(msg.html).toContain("Giữ tài khoản an toàn");
    // Plain-text fallback includes the raw url and expiry.
    expect(msg.text).toContain(url);
    expect(msg.text).toContain("Xác minh email của bạn");
    expect(msg.text).toContain("1 giờ");
  });

  it("renders English copy when locale is 'en'", () => {
    const msg = verificationEmail("user@example.com", url, "en", DEFAULT_BRAND, baseOpts);
    expect(msg.subject).toBe(`${DEFAULT_BRAND.email.name} — Verify your email`);
    expect(msg.html).toContain("Verify your email address");
    expect(msg.html).toContain("Verify email"); // CTA label
    expect(msg.html).toContain("was just used to create an account");
    expect(msg.text).toContain("Verify your email address");
    expect(msg.html).not.toContain("Xác minh email của bạn");
  });

  it("keeps a brand name with '&' raw in the subject/text but escaped in HTML", () => {
    const msg = verificationEmail("user@example.com", url, "vi", AMPERSAND_BRAND, baseOpts);
    expect(msg.subject).toContain("A & B");
    expect(msg.subject).not.toContain("&amp;");
    expect(msg.text).toContain("A & B");
    expect(msg.html).toContain("A &amp; B");
    expect(msg.html).not.toContain("A & B");
  });

  it("uses a per-request brand's name and accent color", () => {
    const msg = verificationEmail("user@example.com", url, "vi", HOC_VUI, baseOpts);
    expect(msg.subject).toContain(HOC_VUI.email.name);
    expect(msg.html).toContain(HOC_VUI.email.name);
    expect(msg.html).toContain(HOC_VUI.ramps.primary[600]);
    expect(msg.html).toContain(`© ${HOC_VUI.email.name}`);
  });

  it("keeps the other auth emails unchanged", () => {
    const readFixture = (name: string) =>
      readFileSync(join(__dirname, "__fixtures__", name), "utf8").replace(/\r\n/g, "\n");
    const normalize = (html: string) => html.replace(/\r\n/g, "\n");

    expect(
      normalize(
        magicLinkEmail("user@example.com", "https://example.com/x?token=abc", "vi", getBrand())
          .html,
      ),
    ).toBe(readFixture("magic-link.vi.html"));
    expect(
      normalize(
        resetPasswordEmail("user@example.com", "https://example.com/x?token=abc", "vi", getBrand())
          .html,
      ),
    ).toBe(readFixture("reset-password.vi.html"));
    expect(
      normalize(
        accountExistsEmail("user@example.com", "https://example.com/x?token=abc", "en", getBrand())
          .html,
      ),
    ).toBe(readFixture("account-exists.en.html"));
  });

  it("renders request details (Vietnam time + device) when requestedAt is provided", () => {
    const msg = verificationEmail("user@example.com", url, "vi", DEFAULT_BRAND, {
      ...baseOpts,
      requestedAt: new Date("2026-11-22T03:42:00Z"),
      device: "Chrome trên Windows",
    });
    expect(msg.html).toContain("Chi tiết yêu cầu");
    expect(msg.html).toContain("10:42, 22/11/2026");
    expect(msg.html).toContain("Chrome trên Windows");
  });

  it("omits the details box when requestedAt is absent but keeps the warning and tips", () => {
    const msg = verificationEmail("user@example.com", url, "vi", DEFAULT_BRAND, baseOpts);
    expect(msg.html).not.toContain("Chi tiết yêu cầu");
    expect(msg.html).toContain("Không phải bạn đăng ký?");
    expect(msg.html).toContain("Giữ tài khoản an toàn");
  });

  it("omits the device row when device is null", () => {
    const msg = verificationEmail("user@example.com", url, "vi", DEFAULT_BRAND, {
      ...baseOpts,
      requestedAt: new Date("2026-11-22T03:42:00Z"),
      device: null,
    });
    expect(msg.html).not.toContain("Thiết bị:");
  });

  it("uses the TTL numbers from options (and not a hardcoded 72)", () => {
    const msg = verificationEmail("user@example.com", url, "vi", DEFAULT_BRAND, {
      ...baseOpts,
      expiresInHours: 2,
      unverifiedTtlHours: 48,
    });
    expect(msg.html).toContain("2 giờ");
    expect(msg.html).toContain("48 giờ");
    expect(msg.html).not.toContain("72 giờ");
  });

  it("escapes the recipient and device values", () => {
    const msg = verificationEmail('a"<b>@x.com', url, "vi", DEFAULT_BRAND, {
      ...baseOpts,
      requestedAt: new Date("2026-11-22T03:42:00Z"),
      device: "<script>alert(1)</script>",
    });
    expect(msg.html).toContain("&lt;script&gt;");
    expect(msg.html).not.toContain("<script>alert");
    expect(msg.html).toContain("a&quot;&lt;b&gt;@x.com");
  });

  it("renders English warning, request details and origin tip", () => {
    const msg = verificationEmail("user@example.com", url, "en", DEFAULT_BRAND, {
      ...baseOpts,
      requestedAt: new Date("2026-11-22T03:42:00Z"),
    });
    expect(msg.html).toContain("Not you?");
    expect(msg.html).toContain("Request details");
    expect(msg.html).toContain("https://example.com");
  });

  it("includes the link and TTLs in the plain-text body", () => {
    const msg = verificationEmail("user@example.com", url, "vi", DEFAULT_BRAND, baseOpts);
    expect(msg.text).toContain(url);
    expect(msg.text).toContain("1 giờ");
    expect(msg.text).toContain("72 giờ");
  });

  it("keeps the origin unescaped in the plain-text body", () => {
    const origin = "https://a.example?x=1&y=2";
    const msg = verificationEmail("user@example.com", url, "vi", DEFAULT_BRAND, {
      ...baseOpts,
      origin,
    });
    expect(msg.text).toContain(origin);
    expect(msg.text).not.toContain("&amp;");
    expect(msg.html).toContain("https://a.example?x=1&amp;y=2");
  });
});

describe("magicLinkEmail", () => {
  const url = "https://app.example.com/magic?token=xyz";

  it("defaults to Vietnamese sign-in copy", () => {
    const msg = magicLinkEmail("a@b.com", url);
    expect(msg.subject).toBe(`${DEFAULT_BRAND.email.name} — Liên kết đăng nhập`);
    expect(msg.html).toContain("Đăng nhập nhanh");
    expect(msg.html).toContain("Đăng nhập"); // CTA
    expect(msg.html).toContain(url);
    expect(msg.text).toContain(url);
  });

  it("renders English sign-in copy", () => {
    const msg = magicLinkEmail("a@b.com", url, "en");
    expect(msg.subject).toBe(`${DEFAULT_BRAND.email.name} — Your sign-in link`);
    expect(msg.html).toContain("Quick Sign-In");
    expect(msg.html).toContain("Welcome back!");
    expect(msg.text).toContain("Your sign-in link");
  });

  it("honors a per-request brand", () => {
    const msg = magicLinkEmail("a@b.com", url, "en", HOC_VUI);
    expect(msg.subject).toContain(HOC_VUI.email.name);
    expect(msg.html).toContain(HOC_VUI.ramps.primary[600]);
  });
});

describe("resetPasswordEmail", () => {
  const url = "https://app.example.com/reset?token=r";

  it("defaults to Vietnamese reset copy", () => {
    const msg = resetPasswordEmail("a@b.com", url);
    expect(msg.subject).toBe(`${DEFAULT_BRAND.email.name} — Đặt lại mật khẩu`);
    expect(msg.html).toContain("Đặt lại mật khẩu của bạn");
    expect(msg.html).toContain(url);
    expect(msg.text).toContain(url);
    expect(msg.text).toContain("Mật khẩu của bạn sẽ không thay đổi");
  });

  it("renders English reset copy", () => {
    const msg = resetPasswordEmail("a@b.com", url, "en");
    expect(msg.subject).toBe(`${DEFAULT_BRAND.email.name} — Reset your password`);
    expect(msg.html).toContain("Reset your password");
    expect(msg.html).toContain("We received a request to reset");
    expect(msg.text).toContain("Your password will remain unchanged");
  });

  it("honors a per-request brand", () => {
    const msg = resetPasswordEmail("a@b.com", url, "vi", HOC_VUI);
    expect(msg.html).toContain(HOC_VUI.email.name);
    expect(msg.html).toContain(HOC_VUI.ramps.primary[600]);
  });
});

describe("accountExistsEmail", () => {
  const signInUrl = "https://app.example.com/login";

  it("defaults to Vietnamese 'account exists' copy and the owner brand", () => {
    const msg = accountExistsEmail("user@example.com", signInUrl);
    expect(msg.to).toBe("user@example.com");
    expect(msg.subject).toBe(`${DEFAULT_BRAND.email.name} — Tài khoản đã tồn tại`);
    expect(msg.html).toContain("Bạn đã có tài khoản");
    expect(msg.html).toContain("Đăng nhập"); // CTA label
    expect(msg.html).toContain(signInUrl);
    expect(msg.html).toContain(`href="${signInUrl}"`);
    expect(msg.html).toContain(DEFAULT_BRAND.email.name);
    expect(msg.html).toContain(DEFAULT_BRAND.ramps.primary[600]);
    // Privacy-preserving: never asserts the account is verified or reveals more.
    expect(msg.html).toContain("đăng nhập bằng liên kết qua email");
    expect(msg.text).toContain("đăng nhập bằng liên kết qua email");
    expect(msg.text).toContain(signInUrl);
  });

  it("renders English copy when locale is 'en'", () => {
    const msg = accountExistsEmail("user@example.com", signInUrl, "en");
    expect(msg.subject).toBe(`${DEFAULT_BRAND.email.name} — You already have an account`);
    expect(msg.html).toContain("You already have an account");
    expect(msg.html).toContain("Sign in"); // CTA label
    expect(msg.html).toContain("an email sign-in link");
    expect(msg.html).not.toContain("Bạn đã có tài khoản");
    expect(msg.text).toContain("an email sign-in link");
    expect(msg.text).toContain(signInUrl);
  });

  it("uses a per-request brand's name and accent color", () => {
    const msg = accountExistsEmail("user@example.com", signInUrl, "vi", HOC_VUI);
    expect(msg.subject).toContain(HOC_VUI.email.name);
    expect(msg.html).toContain(HOC_VUI.email.name);
    expect(msg.html).toContain(HOC_VUI.ramps.primary[600]);
    expect(msg.html).toContain(`© ${HOC_VUI.email.name}`);
  });
});

describe("adminOrderNotificationEmail", () => {
  const order = { orderCode: "ORD-123", amount: 199000, planKey: "premium", interval: "MONTH" };

  it("includes order details, formatted amount and uppercased plan (MONTH → Tháng)", () => {
    const msg = adminOrderNotificationEmail("admin@site.com", order, {
      name: "Nguyen Van A",
      email: "buyer@site.com",
    });
    expect(msg.to).toBe("admin@site.com");
    expect(msg.subject).toContain("ORD-123");
    expect(msg.html).toContain("ORD-123");
    expect(msg.html).toContain("Nguyen Van A");
    expect(msg.html).toContain("buyer@site.com");
    expect(msg.html).toContain("PREMIUM"); // uppercased planKey
    expect(msg.html).toContain("Tháng"); // MONTH branch
    expect(msg.html).toContain("199.000 ₫"); // vi-VN grouped amount
    expect(msg.text).toContain("ORD-123");
    expect(msg.text).toContain("199.000 ₫");
    expect(msg.text).toContain("buyer@site.com");
  });

  it("maps interval YEAR to 'Năm'", () => {
    const msg = adminOrderNotificationEmail(
      "admin@site.com",
      { ...order, interval: "YEAR" },
      { name: "X", email: "e@e.com" },
    );
    expect(msg.html).toContain("Năm");
    expect(msg.html).not.toContain("(Tháng)");
  });

  it("falls back to 'Chưa đặt tên' when the user has no name", () => {
    const withNull = adminOrderNotificationEmail("admin@site.com", order, {
      name: null,
      email: "e@e.com",
    });
    expect(withNull.html).toContain("Chưa đặt tên");
    const withEmpty = adminOrderNotificationEmail("admin@site.com", order, {
      name: "",
      email: "e@e.com",
    });
    expect(withEmpty.html).toContain("Chưa đặt tên");
  });

  it("HTML-escapes a malicious user name and email", () => {
    const msg = adminOrderNotificationEmail("admin@site.com", order, {
      name: `<img src=x onerror="alert('&1')">`,
      email: "a<b>@site.com",
    });
    expect(msg.html).toContain("&lt;img src=x onerror=&quot;alert(&#39;&amp;1&#39;)&quot;&gt;");
    expect(msg.html).not.toContain("<img src=x onerror");
    expect(msg.html).toContain("a&lt;b&gt;@site.com");
  });

  it("builds the admin URL from NEXT_PUBLIC_APP_URL, defaulting to localhost", () => {
    const def = adminOrderNotificationEmail("admin@site.com", order, {
      name: "A",
      email: "e@e.com",
    });
    expect(def.html).toContain("http://localhost:3000/admin/orders?status=PENDING");

    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://prod.example.com");
    const prod = adminOrderNotificationEmail("admin@site.com", order, {
      name: "A",
      email: "e@e.com",
    });
    expect(prod.html).toContain("https://prod.example.com/admin/orders?status=PENDING");
    expect(prod.text).toContain("https://prod.example.com/admin/orders?status=PENDING");
  });
});

describe("adminOrderAutoActivatedEmail", () => {
  const order = { orderCode: "ORD-999", amount: 99000, planKey: "ultra", interval: "MONTH" };

  it("describes the auto-activation and links to the order query URL", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://prod.example.com");
    const msg = adminOrderAutoActivatedEmail("admin@site.com", order, {
      name: "Buyer",
      email: "buyer@site.com",
    });
    expect(msg.subject).toContain("ORD-999");
    expect(msg.subject).toContain("tự động kích hoạt");
    expect(msg.html).toContain("tự động kích hoạt");
    expect(msg.html).toContain("Buyer");
    expect(msg.html).toContain("ULTRA");
    expect(msg.html).toContain("Tháng");
    expect(msg.html).toContain("99.000 ₫");
    // Auto-activated uses the ?q=<code> query URL (not ?status=PENDING).
    expect(msg.html).toContain("https://prod.example.com/admin/orders?q=ORD-999");
    expect(msg.text).toContain("https://prod.example.com/admin/orders?q=ORD-999");
  });

  it("maps YEAR interval and defaults name/url", () => {
    const msg = adminOrderAutoActivatedEmail(
      "admin@site.com",
      { ...order, interval: "YEAR" },
      { name: null, email: "e@e.com" },
    );
    expect(msg.html).toContain("Năm");
    expect(msg.html).toContain("Chưa đặt tên");
    expect(msg.html).toContain("http://localhost:3000/admin/orders?q=ORD-999");
  });

  it("escapes a malicious name", () => {
    const msg = adminOrderAutoActivatedEmail("admin@site.com", order, {
      name: "<script>x</script>",
      email: "e@e.com",
    });
    expect(msg.html).toContain("&lt;script&gt;x&lt;/script&gt;");
    expect(msg.html).not.toContain("<script>x</script>");
  });
});

describe("healthIncidentEmail", () => {
  it("formats opened and closed incidents with friendly labels and includes health link", () => {
    const msg = healthIncidentEmail("admin@example.com", {
      opened: [
        "db",
        "logdir",
        "cron:asr-sweep:failed",
        "cron:subscriptions:overdue",
        "cron:media-purge:hung",
      ],
      closed: ["cron:unverified-accounts:failed"],
      appUrl: "https://my-app.com",
    });

    expect(msg.to).toBe("admin@example.com");
    expect(msg.subject.toLowerCase()).toContain("sự cố");
    // Friendly labels
    expect(msg.html).toContain("Cơ sở dữ liệu không trả lời");
    expect(msg.html).toContain("Thư mục log không ghi được");
    expect(msg.html).toContain("Cron asr-sweep hỏng");
    expect(msg.html).toContain("Cron subscriptions quá giờ");
    expect(msg.html).toContain("Cron media-purge treo");
    expect(msg.html).toContain("Cron unverified-accounts hỏng");
    // Link to admin health
    expect(msg.html).toContain("https://my-app.com/admin/health");
    expect(msg.text).toContain("https://my-app.com/admin/health");
  });

  it("handles only closed incidents (hệ thống đã ổn lại)", () => {
    const msg = healthIncidentEmail("admin@example.com", {
      opened: [],
      closed: ["db"],
      appUrl: "https://my-app.com",
    });

    expect(msg.subject).toContain("đã ổn lại");
    expect(msg.html).toContain("Cơ sở dữ liệu không trả lời");
    expect(msg.html).toContain("https://my-app.com/admin/health");
  });

  it("escapes malicious incident text in html", () => {
    const msg = healthIncidentEmail("admin@example.com", {
      opened: ["<script>alert(1)</script>"],
      closed: [],
      appUrl: "https://my-app.com",
    });

    expect(msg.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(msg.html).not.toContain("<script>alert(1)</script>");
  });
});

describe("errorBulletinEmail", () => {
  it("renders 500 error groups with links to specific fingerprint pages and escapes text", () => {
    const groups = [
      {
        fp: "fp1234567890abcd",
        source: "api" as const,
        level: "error" as const,
        msg: "Failed to load outline for <script>bad</script>",
        route: "/api/courses/test",
        status: 500,
        count: 14,
        firstSeen: "2026-11-13T08:00:00.000Z",
        lastSeen: "2026-11-13T09:00:00.000Z",
        firstSeenTruncated: false,
        latest: {
          ts: "2026-11-13T09:00:00.000Z",
          level: "error" as const,
          source: "api" as const,
          msg: "Failed to load outline for <script>bad</script>",
          version: "prod-v1.11.0",
        },
        hourly: new Array(24).fill(0),
      },
    ];

    const issues = new Map([
      [
        "fp1234567890abcd",
        {
          status: "RESOLVED" as const,
          resolvedAt: new Date("2026-11-13T08:30:00.000Z"),
          resolvedVersion: "prod-v1.10.9",
          lastNotifiedAt: null,
        },
      ],
    ]);

    const msg = errorBulletinEmail("admin@example.com", {
      groups,
      issues,
      appUrl: "https://my-app.com",
    });

    expect(msg.to).toBe("admin@example.com");
    expect(msg.subject).toContain("Bản tin lỗi");
    expect(msg.html).toContain("Tái phát");
    expect(msg.html).toContain("prod-v1.10.9");
    expect(msg.html).toContain("prod-v1.11.0");
    expect(msg.html).toContain("&lt;script&gt;bad&lt;/script&gt;");
    expect(msg.html).not.toContain("<script>bad</script>");
    expect(msg.html).toContain("https://my-app.com/admin/health/errors/fp1234567890abcd");
    expect(msg.text).toContain("https://my-app.com/admin/health/errors/fp1234567890abcd");
  });
});

describe("loginWarningEmail", () => {
  it("renders bilingual content with deviceCount, limit, planName and account security link", () => {
    const msg = loginWarningEmail("user@example.com", {
      deviceCount: 4,
      limit: 2,
      planName: "Free",
      appUrl: "https://my-app.com",
    });

    expect(msg.to).toBe("user@example.com");
    expect(msg.subject).toContain("Cảnh báo đăng nhập");
    expect(msg.subject).toContain("Sign-in warning");

    // Vietnamese section
    expect(msg.html).toContain("4 thiết bị trong 24 giờ");
    expect(msg.html).toContain("vượt giới hạn <strong>2 thiết bị</strong>");
    expect(msg.html).toContain("gói <strong>Free</strong>");
    expect(msg.html).toContain("đổi mật khẩu");

    // English section
    expect(msg.html).toContain("4 devices in the last 24 hours");
    expect(msg.html).toContain("device limit of <strong>2</strong>");
    expect(msg.html).toContain("change your password");

    // Account security link
    expect(msg.html).toContain("https://my-app.com/account/security");
    expect(msg.text).toContain("https://my-app.com/account/security");
  });

  it("escapes malicious planName in html", () => {
    const msg = loginWarningEmail("user@example.com", {
      deviceCount: 3,
      limit: 2,
      planName: "<b>Ultra</b>",
      appUrl: "https://my-app.com",
    });

    expect(msg.html).toContain("&lt;b&gt;Ultra&lt;/b&gt;");
    expect(msg.html).not.toContain("<b>Ultra</b>");
  });
});

describe("subscriptionExpiryEmail", () => {
  const E = new Date("2026-11-30T20:00:00.000Z"); // 01/12/2026 VN
  const GRACE_END = new Date("2026-12-07T20:00:00.000Z");
  const URL = "https://app.test/upgrade?plan=premium&interval=MONTH";

  it("renders T7 with brand name, VN date, and renewal url", () => {
    const msg = subscriptionExpiryEmail(
      "teacher@example.com",
      {
        stage: "T7",
        tierName: "PREMIUM",
        expiresAt: E,
        graceEndsAt: GRACE_END,
        name: "Cô Lan",
        url: URL,
      },
      HOC_VUI,
    );
    expect(msg.to).toBe("teacher@example.com");
    expect(msg.subject).toContain(HOC_VUI.email.name);
    expect(msg.subject).toContain("sắp hết hạn");
    expect(msg.html).toContain("01/12/2026");
    expect(msg.html).toContain(URL);
    expect(msg.text).toContain(URL);
  });

  it("HTML-escapes malicious name", () => {
    const msg = subscriptionExpiryEmail("teacher@example.com", {
      stage: "T3",
      tierName: "PREMIUM",
      expiresAt: E,
      graceEndsAt: GRACE_END,
      name: "<img src=x onerror=alert(1)>",
      url: URL,
    });
    expect(msg.html).toContain("&lt;img");
    expect(msg.html).not.toContain("<img src=x");
  });

  it("shows teacher usage only when over free limit or having private courses", () => {
    const withUsage = subscriptionExpiryEmail("t@example.com", {
      stage: "T1",
      tierName: "PREMIUM",
      expiresAt: E,
      graceEndsAt: GRACE_END,
      name: "Lan",
      url: URL,
      usage: { seatsUsed: 40, freeSeatLimit: 15, privateCourses: 2 },
    });
    expect(withUsage.html).toContain("40 học sinh");

    const withoutUsage = subscriptionExpiryEmail("t@example.com", {
      stage: "T1",
      tierName: "PREMIUM",
      expiresAt: E,
      graceEndsAt: GRACE_END,
      name: "Lan",
      url: URL,
      usage: { seatsUsed: 5, freeSeatLimit: 15, privateCourses: 0 },
    });
    expect(withoutUsage.html).not.toContain("học sinh trong lớp");
  });

  it("renders EXPIRED email as status-only without renew button, usage line, or renew wording", () => {
    const msg = subscriptionExpiryEmail("t@example.com", {
      stage: "EXPIRED",
      tierName: "PREMIUM",
      expiresAt: E,
      graceEndsAt: GRACE_END,
      name: "Lan",
      url: "https://app.test/account/subscription",
      usage: { seatsUsed: 40, freeSeatLimit: 15, privateCourses: 2 },
    });
    expect(msg.html).toContain("Tài khoản đã chuyển về gói Free");
    expect(msg.html).toContain("Gói PREMIUM của bạn đã kết thúc");
    expect(msg.html).not.toContain("Gia hạn gói");
    expect(msg.html).not.toContain("Gia hạn bất kỳ lúc nào");
    expect(msg.html).not.toContain("học sinh trong lớp");
    expect(msg.html).toContain("Xem gói của bạn");
    expect(msg.html).toContain("https://app.test/account/subscription");
    expect(msg.html).toContain("gói dịch vụ trả phí của tài khoản vừa kết thúc");
    expect(msg.text).not.toContain("học sinh trong lớp");
  });

  it("renders T3 email with renew CTA and active-plan footer", () => {
    const msg = subscriptionExpiryEmail("t@example.com", {
      stage: "T3",
      tierName: "PREMIUM",
      expiresAt: E,
      graceEndsAt: GRACE_END,
      name: "Lan",
      url: URL,
    });
    expect(msg.html).toContain("Gia hạn gói");
    expect(msg.html).toContain("đang có gói dịch vụ trả phí");
  });

  it.each(["T7", "T3", "T1", "GRACE_START", "GRACE_LAST", "EXPIRED"] as const)(
    "stage %s stays transactional (no /pricing, discount, or promo)",
    (stage) => {
      const msg = subscriptionExpiryEmail("t@example.com", {
        stage,
        tierName: "PREMIUM",
        expiresAt: E,
        graceEndsAt: GRACE_END,
        name: "Lan",
        url: URL,
        usage: { seatsUsed: 20, freeSeatLimit: 15, privateCourses: 1 },
      });
      const combined = `${msg.html}\n${msg.text}`.toLowerCase();
      expect(combined).not.toContain("/pricing");
      expect(combined).not.toContain("giảm giá");
      expect(combined).not.toContain("khuyến mãi");
    },
  );
});

describe("certRevokeRequestEmail", () => {
  const studentName = "<img src=x onerror=alert(1)>";
  const reason = '<script>x</script> & "q"';

  it("escapes user-controlled values in the HTML body", () => {
    const msg = certRevokeRequestEmail("admin@example.com", {
      code: "CERT-1",
      studentName,
      reason,
      appUrl: "https://example.com",
    });

    expect(msg.to).toBe("admin@example.com");
    expect(msg.subject).toContain("CERT-1");
    expect(msg.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(msg.html).toContain("&lt;script&gt;x&lt;/script&gt; &amp;");
    expect(msg.html).not.toContain("<script");
    expect(msg.html).not.toContain("<img src=x");
    expect(msg.html).toContain("/admin/certificates");
    expect(msg.text).toContain(studentName);
    expect(msg.text).toContain(reason);
  });
});
