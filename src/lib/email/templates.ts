import { getBrand } from "@/brands/registry";
import type { BrandConfig } from "@/brands/types";
import { vi } from "@/i18n/messages/vi";
import { deriveStatus } from "@/lib/observability/issue-status";
import type { ErrorGroup } from "@/lib/observability/log-reader";
import { expiryEmailCopy, type ExpiryCopyInput } from "@/lib/subscription-reminder-copy";
import { tokens } from "@/styles/color";
import type { EmailMessage } from "./types";

/**
 * Transactional email templates (bilingual vi/en, brand-styled inline so they
 * render in any mail client). Each returns a full {@link EmailMessage}; the auth
 * server passes the result to `sendEmail`. Keep copy short — these are functional.
 */

// Default-brand name — admin/billing emails are ALWAYS the owner's brand.
// The three auth emails (verification / magic link / reset) take an optional
// per-request brand instead (D-154).
const BRAND = getBrand().email.name;

// Email palette resolved from brand.config.ts at render time, so a re-brand
// re-colors transactional mail without touching this file. Emails are always
// light-scheme (see <meta name="color-scheme">), so only light values apply.
const C = {
  primary: tokens.primary[600],
  page: tokens.neutral[50],
  card: tokens.neutral[0],
  border: tokens.neutral[200],
  borderFaint: tokens.neutral[100],
  heading: tokens.neutral[900],
  body: tokens.neutral[600],
  muted: tokens.neutral[500],
  strong: tokens.neutral[700],
  faint: tokens.neutral[400],
} as const;

/**
 * Escape HTML metacharacters before interpolating user-controlled values into
 * an email body. `user.name` is user-editable (profile), so an unescaped name
 * like `<img src=x onerror=…>` would inject markup into the admin's mail client.
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function layout(opts: {
  heading: string;
  intro: string;
  cta?: { label: string; url: string };
  /** Hidden preview text shown in the inbox list, right after <body>. */
  preheader?: string;
  /** Optional "request details" box rendered between the intro and the CTA. */
  details?: { title: string; rows: Array<{ label: string; value: string }> };
  /** Small centred line under the CTA button. May contain markup built by the caller. */
  ctaHint?: string;
  /** Optional warning box rendered after the fallback-link box. */
  notice?: { title: string; paragraphs: string[] };
  /** Optional safety-tips list rendered after the warning box. */
  tips?: { title: string; items: string[] };
  /** Footer lines ("why you received this") rendered before the footnote. */
  reason?: string;
  outro: string;
  footnote: string;
  fallbackLabel?: string;
  /** Notice-box colours (from the brand's premium ramp). */
  noticeColors?: {
    background: string;
    border: string;
    leftBorder: string;
    text: string;
    title: string;
  };
  /** Brand accents (D-154): header wordmark + button/link color. Defaults to the owner brand. */
  brandName?: string;
  brandPrimary?: string;
}): string {
  const { heading, intro, cta, outro, footnote, fallbackLabel } = opts;
  const brandName = opts.brandName ?? BRAND;
  const primary = opts.brandPrimary ?? C.primary;
  const noticeColors = opts.noticeColors ?? {
    background: C.page,
    border: C.border,
    leftBorder: C.primary,
    text: C.body,
    title: C.heading,
  };
  const preheaderHtml = opts.preheader
    ? `\n  <!-- Preheader: dòng xem trước trong hộp thư (ẩn khi mở email) -->\n  <div style="display: none; max-height: 0; overflow: hidden; mso-hide: all; font-size: 1px; line-height: 1px; color: ${C.page};">${opts.preheader}</div>`
    : "";
  const detailsHtml = opts.details
    ? `\n              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: ${C.page}; border: 1px solid ${C.borderFaint}; border-radius: 10px;">
                <tr>
                  <td style="padding: 14px 16px; font-size: 13px; line-height: 1.7; color: ${C.body};">
                    <div style="font-weight: 600; color: ${C.strong}; margin-bottom: 4px;">${opts.details.title}</div>
                    ${opts.details.rows.map((row) => `<div><span style="color: ${C.muted};">${row.label}:</span> ${row.value}</div>`).join("")}
                  </td>
                </tr>
              </table>\n`
    : "";
  const ctaHintHtml = opts.ctaHint
    ? `\n              <p style="font-size: 13px; line-height: 1.6; color: ${C.faint}; margin: 0 0 24px 0; text-align: center;">${opts.ctaHint}</p>\n`
    : "";
  const noticeHtml = opts.notice
    ? `\n              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-top: 24px; background-color: ${noticeColors.background}; border: 1px solid ${noticeColors.border}; border-left: 4px solid ${noticeColors.leftBorder}; border-radius: 10px;">
                <tr>
                  <td style="padding: 16px 18px; font-size: 14px; line-height: 1.6; color: ${noticeColors.text};">
                    <div style="font-size: 15px; font-weight: 700; color: ${noticeColors.title}; margin-bottom: 8px;">${opts.notice.title}</div>
                    ${opts.notice.paragraphs.map((paragraph, index, paragraphs) => `<div${index < paragraphs.length - 1 ? ' style="margin-bottom: 8px;"' : ""}>${paragraph}</div>`).join("")}
                  </td>
                </tr>
              </table>\n`
    : "";
  const tipsHtml = opts.tips
    ? `\n              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-top: 24px; border-top: 1px solid ${C.borderFaint};">
                <tr>
                  <td style="padding-top: 20px; font-size: 13px; line-height: 1.6; color: ${C.faint};">
                    <div style="font-weight: 600; color: ${C.strong}; margin-bottom: 6px;">${opts.tips.title}</div>
                    ${opts.tips.items.map((item, index, items) => `<div${index < items.length - 1 ? ' style="margin-bottom: 4px;"' : ""}>• ${item}</div>`).join("")}
                  </td>
                </tr>
              </table>\n`
    : "";
  const reasonHtml = opts.reason ? `${opts.reason}<br><br>` : "";
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>${heading}</title>
</head>
<body style="margin: 0; padding: 0; width: 100%; background-color: ${C.page}; -webkit-font-smoothing: antialiased; -text-size-adjust: 100%; -ms-text-size-adjust: 100%;">${preheaderHtml}
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: ${C.page}; width: 100%; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
    <tr>
      <td align="center" style="padding: 40px 16px;">
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 540px; background-color: ${C.card}; border: 1px solid ${C.border}; border-radius: 16px; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.03); overflow: hidden;">
          <!-- Top Accent Bar -->
          <tr>
            <td height="4" style="background-color: ${primary}; line-height: 4px; font-size: 4px;">&nbsp;</td>
          </tr>
          <!-- Main Content Body -->
          <tr>
            <td style="padding: 40px 32px 32px 32px;">
              <!-- Header / Logo -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 32px;">
                <tr>
                  <td>
                    <span style="font-size: 20px; font-weight: 800; color: ${primary}; letter-spacing: -0.5px;">${brandName}</span>
                  </td>
                </tr>
              </table>
              
              <!-- Heading -->
              <h1 style="font-size: 22px; font-weight: 700; color: ${C.heading}; margin: 0 0 16px 0; line-height: 1.3; letter-spacing: -0.2px;">${heading}</h1>
              
              <!-- Intro text -->
              <p style="font-size: 15px; line-height: 1.6; color: ${C.body}; margin: 0 0 24px 0;">${intro}</p>
${detailsHtml}              
              <!-- CTA Button Section -->
              ${
                cta
                  ? `
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin: 28px 0;">
                <tr>
                  <td align="center">
                    <table border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td align="center" bgcolor="${primary}" style="border-radius: 8px;">
                          <a href="${cta.url}" target="_blank" style="display: inline-block; padding: 14px 32px; font-size: 15px; font-weight: 600; color: ${C.card}; text-decoration: none; border-radius: 8px; border: 1px solid ${primary};">
                            ${cta.label}
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
${ctaHintHtml}              
              <!-- Fallback Link Details -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-top: 28px; background-color: ${C.page}; border: 1px solid ${C.borderFaint}; border-radius: 10px; table-layout: fixed; width: 100%;">
                <tr>
                  <td style="padding: 16px; font-size: 12px; line-height: 1.5; color: ${C.muted}; word-break: break-all;">
                    <div style="margin-bottom: 6px; font-weight: 500; color: ${C.strong};">${fallbackLabel || "If the button above does not work, copy and paste this URL into your browser:"}</div>
                    <a href="${cta.url}" target="_blank" style="color: ${primary}; text-decoration: underline; word-wrap: break-word; word-break: break-all;">${cta.url}</a>
                  </td>
                </tr>
              </table>
              `
                  : ""
              }
${noticeHtml}${tipsHtml}              
              <!-- Outro text -->
              ${outro ? `<p style="font-size: 13px; line-height: 1.6; color: ${C.muted}; margin: 24px 0 0 0; border-top: 1px solid ${C.borderFaint}; padding-top: 24px;">${outro}</p>` : ""}
            </td>
          </tr>
        </table>
        
        <!-- Footnote / Footer -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 540px; margin-top: 24px;">
          <tr>
            <td align="center" style="font-size: 12px; color: ${C.faint};">
              ${reasonHtml}${footnote}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Format a moment in Vietnam time (`HH:mm, dd/MM/yyyy`) without relying on the
 * runtime's locale ordering. Used in the verification "request details" box.
 */
function formatRequestedAt(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(date);
  const get = (type: "hour" | "minute" | "day" | "month" | "year") =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("hour")}:${get("minute")}, ${get("day")}/${get("month")}/${get("year")}`;
}

function authTranslations(brandName: string) {
  return {
    vi: {
      verification: {
        subject: `${brandName} — Xác minh email`,
        heading: "Xác minh email của bạn",
        intro: (email: string) =>
          `Địa chỉ <strong>${email}</strong> vừa được dùng để tạo tài khoản tại ${brandName}. Nếu đó là bạn, hãy bấm nút bên dưới để xác minh email và kích hoạt tài khoản.`,
        ctaLabel: "Xác minh email",
        detailsTitle: "Chi tiết yêu cầu",
        timeLabel: "Thời gian",
        deviceLabel: "Thiết bị",
        timeSuffix: " (giờ Việt Nam)",
        ctaHint: (expiresInHours: number) =>
          `Ở bước tiếp theo, bạn sẽ nhập mật khẩu đã đặt lúc đăng ký.<br>Liên kết hết hạn sau <strong>${expiresInHours} giờ</strong>.`,
        noticeTitle: "⚠️ Không phải bạn đăng ký?",
        noticeParagraphs: (unverifiedTtlHours: number) => [
          `<strong>Đừng bấm nút xác minh.</strong> Bạn không cần làm gì thêm. Tài khoản chưa xác minh không đăng nhập được và sẽ tự động bị xoá sau ${unverifiedTtlHours} giờ.`,
          `Nếu bạn muốn tự dùng email này, hãy vào trang đăng nhập và chọn <strong>“Quên mật khẩu”</strong> để đặt mật khẩu của riêng bạn. Mật khẩu do người khác đặt sẽ bị huỷ.`,
        ],
        tipsTitle: "🔒 Giữ tài khoản an toàn",
        tipsItems: (origin: string) => [
          `${brandName} <strong>không bao giờ</strong> hỏi mật khẩu hoặc mã xác minh qua email, tin nhắn hay điện thoại.`,
          `Liên kết chính thức luôn bắt đầu bằng <strong>${origin}</strong>. Hãy kiểm tra trước khi bấm.`,
          `Không chuyển tiếp email này cho người khác.`,
        ],
        reason: (email: string) =>
          `Bạn nhận email này vì địa chỉ ${email} được dùng để đăng ký tại ${brandName}.<br>Đây là email tự động, vui lòng không trả lời.`,
        preheader:
          "Xác minh email để kích hoạt tài khoản. Không phải bạn đăng ký? Đừng bấm vào liên kết.",
        fallbackLabel:
          "Nếu nút trên không hoạt động, bạn có thể sao chép và dán liên kết này vào trình duyệt:",
        text: (url: string, expiresInHours: number, unverifiedTtlHours: number, origin: string) =>
          `Xác minh email của bạn:\n${url}\n\nLiên kết hết hạn sau ${expiresInHours} giờ.\n\nKhông phải bạn đăng ký? Đừng bấm nút xác minh. Tài khoản chưa xác minh không đăng nhập được và sẽ tự động bị xoá sau ${unverifiedTtlHours} giờ. Nếu bạn muốn tự dùng email này, hãy vào trang đăng nhập và chọn "Quên mật khẩu" để đặt mật khẩu của riêng bạn. Mật khẩu do người khác đặt sẽ bị huỷ.\n\n${brandName} không bao giờ hỏi mật khẩu hoặc mã xác minh qua email, tin nhắn hay điện thoại. Liên kết chính thức luôn bắt đầu bằng ${origin}.\n\nĐây là email tự động, vui lòng không trả lời.`,
      },
      magicLink: {
        subject: `${brandName} — Liên kết đăng nhập`,
        heading: "Đăng nhập nhanh",
        intro:
          "Chào mừng bạn quay trở lại! Vui lòng bấm vào nút bên dưới để đăng nhập vào tài khoản của bạn ngay lập tức mà không cần mật khẩu.",
        ctaLabel: "Đăng nhập",
        outro:
          "💡 Liên kết đăng nhập này chỉ có hiệu lực một lần và sẽ hết hạn sớm. Nếu bạn không yêu cầu đăng nhập, vui lòng bỏ qua email này.",
        fallbackLabel:
          "Nếu nút trên không hoạt động, bạn có thể sao chép và dán liên kết này vào trình duyệt:",
        text: (url: string) =>
          `Liên kết đăng nhập của bạn:\n${url}\n\nLiên kết này chỉ có hiệu lực một lần và sẽ hết hạn sớm. Nếu bạn không yêu cầu đăng nhập, vui lòng bỏ qua email này.`,
      },
      resetPassword: {
        subject: `${brandName} — Đặt lại mật khẩu`,
        heading: "Đặt lại mật khẩu của bạn",
        intro:
          "Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn. Vui lòng bấm vào nút bên dưới để tiến hành chọn mật khẩu mới.",
        ctaLabel: "Đặt lại mật khẩu",
        outro:
          "⚠️ Nếu bạn không yêu cầu đặt lại mật khẩu, bạn có thể bỏ qua email này một cách an toàn. Mật khẩu của bạn sẽ không thay đổi.",
        fallbackLabel:
          "Nếu nút trên không hoạt động, bạn có thể sao chép và dán liên kết này vào trình duyệt:",
        text: (url: string) =>
          `Đặt lại mật khẩu của bạn:\n${url}\n\nNếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này. Mật khẩu của bạn sẽ không thay đổi.`,
      },
      accountExists: {
        subject: `${brandName} — Tài khoản đã tồn tại`,
        heading: "Bạn đã có tài khoản",
        intro: `Vừa có người dùng địa chỉ email này để đăng ký một tài khoản mới tại ${brandName}, nhưng email này đã được liên kết với một tài khoản sẵn có. Nếu đó là bạn, hãy bấm nút bên dưới để đăng nhập. Nếu bạn quên mật khẩu hoặc chưa từng đặt mật khẩu, hãy dùng “Quên mật khẩu” hoặc đăng nhập bằng liên kết qua email ở trang đăng nhập.`,
        ctaLabel: "Đăng nhập",
        outro:
          "🔒 Nếu bạn không thực hiện thao tác này, có thể ai đó đã nhập nhầm email — bạn có thể bỏ qua email này. Tài khoản và mật khẩu của bạn vẫn an toàn, không có gì thay đổi.",
        fallbackLabel:
          "Nếu nút trên không hoạt động, bạn có thể sao chép và dán liên kết này vào trình duyệt:",
        text: (url: string) =>
          `Email này đã được liên kết với một tài khoản tại ${brandName}. Đăng nhập tại:\n${url}\n\nNếu bạn quên mật khẩu hoặc chưa từng đặt mật khẩu, hãy dùng "Quên mật khẩu" hoặc đăng nhập bằng liên kết qua email ở trang đăng nhập. Nếu bạn không thực hiện thao tác này, hãy bỏ qua email — tài khoản của bạn vẫn an toàn.`,
      },
    },
    en: {
      verification: {
        subject: `${brandName} — Verify your email`,
        heading: "Verify your email address",
        intro: (email: string) =>
          `The address <strong>${email}</strong> was just used to create an account at ${brandName}. If this was you, click the button below to verify your email and activate your account.`,
        ctaLabel: "Verify email",
        detailsTitle: "Request details",
        timeLabel: "Time",
        deviceLabel: "Device",
        timeSuffix: " (Vietnam time)",
        ctaHint: (expiresInHours: number) =>
          `In the next step, you'll enter the password you set when signing up.<br>The link expires in <strong>${expiresInHours} ${expiresInHours === 1 ? "hour" : "hours"}</strong>.`,
        noticeTitle: "⚠️ Not you?",
        noticeParagraphs: (unverifiedTtlHours: number) => [
          `<strong>Don't click the verify button.</strong> You don't need to do anything else. Unverified accounts cannot sign in and will be automatically deleted after ${unverifiedTtlHours} hours.`,
          `If you want to use this email yourself, go to the sign-in page and choose <strong>“Forgot password”</strong> to set your own password. A password set by someone else will be cancelled.`,
        ],
        tipsTitle: "🔒 Keep your account safe",
        tipsItems: (origin: string) => [
          `${brandName} <strong>never</strong> asks for your password or verification code by email, message, or phone.`,
          `Official links always start with <strong>${origin}</strong>. Check before you click.`,
          `Do not forward this email to anyone.`,
        ],
        reason: (email: string) =>
          `You received this email because the address ${email} was used to sign up at ${brandName}.<br>This is an automated email, please do not reply.`,
        preheader: "Verify your email to activate your account. Not you? Don't click the link.",
        fallbackLabel:
          "If the button above doesn't work, you can copy and paste this link into your browser:",
        text: (url: string, expiresInHours: number, unverifiedTtlHours: number, origin: string) =>
          `Verify your email address:\n${url}\n\nThis link expires in ${expiresInHours} ${expiresInHours === 1 ? "hour" : "hours"}.\n\nNot you? Don't click the verify button. Unverified accounts cannot sign in and will be automatically deleted after ${unverifiedTtlHours} hours. If you want to use this email yourself, go to the sign-in page and choose "Forgot password" to set your own password. A password set by someone else will be cancelled.\n\n${brandName} never asks for your password or verification code by email, message, or phone. Official links always start with ${origin}.\n\nThis is an automated email, please do not reply.`,
      },
      magicLink: {
        subject: `${brandName} — Your sign-in link`,
        heading: "Quick Sign-In",
        intro:
          "Welcome back! Please click the button below to sign in to your account instantly. No password is required.",
        ctaLabel: "Sign in",
        outro:
          "💡 This sign-in link is valid for one-time use only and will expire soon. If you did not request to sign in, please ignore this email.",
        fallbackLabel:
          "If the button above doesn't work, you can copy and paste this link into your browser:",
        text: (url: string) =>
          `Your sign-in link:\n${url}\n\nThis sign-in link is valid for one-time use only and will expire soon. If you did not request to sign in, please ignore this email.`,
      },
      resetPassword: {
        subject: `${brandName} — Reset your password`,
        heading: "Reset your password",
        intro:
          "We received a request to reset the password for your account. Click the button below to set a new password.",
        ctaLabel: "Reset password",
        outro:
          "⚠️ If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.",
        fallbackLabel:
          "If the button above doesn't work, you can copy and paste this link into your browser:",
        text: (url: string) =>
          `Reset your password:\n${url}\n\nIf you did not request a password reset, please ignore this email. Your password will remain unchanged.`,
      },
      accountExists: {
        subject: `${brandName} — You already have an account`,
        heading: "You already have an account",
        intro: `Someone just tried to create a new ${brandName} account with this email address, but it's already linked to an existing account. If this was you, click the button below to sign in. If you've forgotten your password or never set one, use the "Forgot password" link or sign in with an email sign-in link on the sign-in page.`,
        ctaLabel: "Sign in",
        outro:
          "🔒 If you didn't do this, someone may have mistyped their email — you can safely ignore this message. Your account and password remain unchanged and secure.",
        fallbackLabel:
          "If the button above doesn't work, you can copy and paste this link into your browser:",
        text: (url: string) =>
          `This email is already linked to a ${brandName} account. Sign in at:\n${url}\n\nForgot your password or never set one? Use "Forgot password" or an email sign-in link on the sign-in page. If you didn't do this, you can safely ignore this email — your account is secure.`,
      },
    },
  };
}

export interface VerificationEmailOptions {
  requestedAt?: Date; // only for the sign-up send; absent ⇒ no details box
  device?: string | null; // from describeUserAgent(); null/undefined ⇒ no "Thiết bị" row
  expiresInHours: number;
  unverifiedTtlHours: number;
  origin: string; // e.g. "https://ngoinhanho.com.vn" — used in the tip "Liên kết chính thức luôn bắt đầu bằng …"
}

export function verificationEmail(
  to: string,
  url: string,
  locale: "vi" | "en",
  brand: BrandConfig,
  opts: VerificationEmailOptions,
): EmailMessage {
  // `subject`/`text` are not HTML: the raw brand name must reach the reader,
  // while every string interpolated into `layout` gets the escaped one.
  const rawBrandName = brand.email.name;
  const brandName = escapeHtml(rawBrandName);
  const htmlContent = authTranslations(brandName)[locale].verification;
  const plainContent = authTranslations(rawBrandName)[locale].verification;
  const safeEmail = escapeHtml(to);
  const safeOrigin = escapeHtml(opts.origin);
  const safeDevice = opts.device ? escapeHtml(opts.device) : null;
  const details = opts.requestedAt
    ? {
        title: htmlContent.detailsTitle,
        rows: [
          {
            label: htmlContent.timeLabel,
            value: `${formatRequestedAt(opts.requestedAt)}${htmlContent.timeSuffix}`,
          },
          ...(safeDevice ? [{ label: htmlContent.deviceLabel, value: safeDevice }] : []),
        ],
      }
    : undefined;
  const notice = {
    title: htmlContent.noticeTitle,
    paragraphs: htmlContent.noticeParagraphs(opts.unverifiedTtlHours),
  };
  const tips = {
    title: htmlContent.tipsTitle,
    items: htmlContent.tipsItems(safeOrigin),
  };
  return {
    to,
    subject: plainContent.subject,
    html: layout({
      heading: htmlContent.heading,
      intro: htmlContent.intro(safeEmail),
      preheader: htmlContent.preheader,
      details,
      cta: { label: htmlContent.ctaLabel, url },
      ctaHint: htmlContent.ctaHint(opts.expiresInHours),
      outro: "",
      footnote: `© ${brandName}`,
      fallbackLabel: htmlContent.fallbackLabel,
      notice,
      noticeColors: {
        background: brand.ramps.premium[50],
        border: brand.ramps.premium[200],
        leftBorder: brand.ramps.premium[600],
        text: brand.ramps.premium[800],
        title: brand.ramps.premium[900],
      },
      tips,
      reason: htmlContent.reason(safeEmail),
      brandName,
      brandPrimary: brand.ramps.primary[600],
    }),
    text: plainContent.text(url, opts.expiresInHours, opts.unverifiedTtlHours, opts.origin),
  };
}

export function magicLinkEmail(
  to: string,
  url: string,
  locale: "vi" | "en" = "vi",
  brand: BrandConfig = getBrand(),
): EmailMessage {
  const content = authTranslations(brand.email.name)[locale].magicLink;
  return {
    to,
    subject: content.subject,
    html: layout({
      heading: content.heading,
      intro: content.intro,
      cta: { label: content.ctaLabel, url },
      outro: content.outro,
      footnote: `© ${brand.email.name}`,
      fallbackLabel: content.fallbackLabel,
      brandName: brand.email.name,
      brandPrimary: brand.ramps.primary[600],
    }),
    text: content.text(url),
  };
}

export function resetPasswordEmail(
  to: string,
  url: string,
  locale: "vi" | "en" = "vi",
  brand: BrandConfig = getBrand(),
): EmailMessage {
  const content = authTranslations(brand.email.name)[locale].resetPassword;
  return {
    to,
    subject: content.subject,
    html: layout({
      heading: content.heading,
      intro: content.intro,
      cta: { label: content.ctaLabel, url },
      outro: content.outro,
      footnote: `© ${brand.email.name}`,
      fallbackLabel: content.fallbackLabel,
      brandName: brand.email.name,
      brandPrimary: brand.ramps.primary[600],
    }),
    text: content.text(url),
  };
}

/**
 * Sent to an EXISTING account when someone attempts to sign up again with its
 * email. Better Auth's anti-enumeration behaviour (with requireEmailVerification
 * on) returns a generic "check your email" success and sends nothing, leaving
 * the real owner waiting for a mail that never arrives. This restores a signal
 * without leaking whether the account exists to the person who submitted the
 * form — only the mailbox owner ever sees it. CTA points at the sign-in page.
 */
export function accountExistsEmail(
  to: string,
  signInUrl: string,
  locale: "vi" | "en" = "vi",
  brand: BrandConfig = getBrand(),
): EmailMessage {
  const content = authTranslations(brand.email.name)[locale].accountExists;
  return {
    to,
    subject: content.subject,
    html: layout({
      heading: content.heading,
      intro: content.intro,
      cta: { label: content.ctaLabel, url: signInUrl },
      outro: content.outro,
      footnote: `© ${brand.email.name}`,
      fallbackLabel: content.fallbackLabel,
      brandName: brand.email.name,
      brandPrimary: brand.ramps.primary[600],
    }),
    text: content.text(signInUrl),
  };
}

export function adminOrderNotificationEmail(
  to: string,
  order: { orderCode: string; amount: number; planKey: string; interval: string },
  user: { name?: string | null; email: string },
): EmailMessage {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const adminUrl = `${appUrl}/admin/orders?status=PENDING`;
  const subject = `[${BRAND}] Yêu cầu kích hoạt đơn hàng ${order.orderCode}`;
  const heading = "Yêu cầu thanh toán đơn hàng mới";
  const safeName = escapeHtml(user.name || "Chưa đặt tên");
  const safeEmail = escapeHtml(user.email);
  const intro = `Khách hàng <strong>${safeName}</strong> (${safeEmail}) vừa tạo một đơn hàng thanh toán chuyển khoản qua VietQR. Vui lòng kiểm tra tài khoản ngân hàng của bạn và phê duyệt giao dịch.`;

  const detailsHtml = `
    <div style="background-color: ${C.page}; border: 1px solid ${C.border}; border-radius: 8px; padding: 20px; margin: 20px 0; font-size: 14px; line-height: 1.5; color: ${C.strong};">
      <div style="margin-bottom: 8px;"><strong>Mã đơn hàng:</strong> <code style="background-color: ${C.borderFaint}; padding: 2px 6px; border-radius: 4px; font-family: monospace;">${order.orderCode}</code></div>
      <div style="margin-bottom: 8px;"><strong>Gói học:</strong> ${order.planKey.toUpperCase()} (${order.interval === "MONTH" ? "Tháng" : "Năm"})</div>
      <div style="margin-bottom: 8px;"><strong>Số tiền:</strong> ${order.amount.toLocaleString("vi-VN")} ₫</div>
    </div>
  `;

  return {
    to,
    subject,
    html: layout({
      heading,
      intro: intro + detailsHtml,
      cta: { label: "Xem & Duyệt Đơn Hàng", url: adminUrl },
      outro:
        "💡 Hãy chắc chắn rằng bạn đã nhận được tiền trong tài khoản ngân hàng trước khi kích hoạt gói thành viên.",
      footnote: `© ${BRAND} Admin System`,
      fallbackLabel: "Nếu nút trên không hoạt động, bạn có thể truy cập link trực tiếp dưới đây:",
    }),
    text: `Đơn hàng mới: ${order.orderCode}\nKhách hàng: ${user.email}\nSố tiền: ${order.amount.toLocaleString("vi-VN")} ₫\nGói: ${order.planKey}\nXem và duyệt tại: ${adminUrl}`,
  };
}

/**
 * Admin alert (#93) when a teacher files a certificate revocation request.
 * `code`, `studentName` and `reason` are user-controlled, so every value that
 * reaches the HTML body goes through {@link escapeHtml}; the plain-text part
 * keeps the raw values.
 */
export function certRevokeRequestEmail(
  to: string,
  p: { code: string; studentName: string; reason: string; appUrl: string },
): EmailMessage {
  const adminUrl = `${p.appUrl}/admin/certificates`;
  const subject = `[${BRAND}] Yêu cầu thu hồi chứng chỉ ${p.code}`;
  const heading = "Yêu cầu thu hồi chứng chỉ";
  const safeCode = escapeHtml(p.code);
  const safeName = escapeHtml(p.studentName);
  const safeReason = escapeHtml(p.reason);
  const intro =
    `Giáo viên yêu cầu thu hồi chứng chỉ <strong>${safeCode}</strong> của học sinh ` +
    `<strong>${safeName}</strong>.<br>Lý do: ${safeReason}`;

  return {
    to,
    subject,
    html: layout({
      heading,
      intro,
      cta: { label: "Xử lý tại trang quản trị", url: adminUrl },
      outro: "Vui lòng kiểm tra chứng chỉ và quyết định thu hồi hoặc từ chối yêu cầu.",
      footnote: `© ${BRAND} Admin System`,
      fallbackLabel: "Nếu nút trên không hoạt động, bạn có thể truy cập link trực tiếp dưới đây:",
    }),
    text:
      `Giáo viên yêu cầu thu hồi chứng chỉ ${p.code} của học sinh ${p.studentName}.\n` +
      `Lý do: ${p.reason}\nXử lý tại: ${adminUrl}`,
  };
}

/**
 * Auto-activation tripwire (D-134): sent every time the VietQR webhook matches
 * a bank notification and activates an order without an admin. The admin's job
 * flips from approving to auditing — this mail is the audit signal, so it asks
 * for a bank-statement cross-check instead of an action.
 */
export function adminOrderAutoActivatedEmail(
  to: string,
  order: { orderCode: string; amount: number; planKey: string; interval: string },
  user: { name?: string | null; email: string },
): EmailMessage {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const adminUrl = `${appUrl}/admin/orders?q=${order.orderCode}`;
  const subject = `[${BRAND}] Đơn hàng ${order.orderCode} đã tự động kích hoạt`;
  const heading = "Đơn hàng đã tự động kích hoạt";
  const safeName = escapeHtml(user.name || "Chưa đặt tên");
  const safeEmail = escapeHtml(user.email);
  const intro = `Hệ thống nhận được thông báo chuyển khoản VCB khớp mã đơn và số tiền, nên đã <strong>tự động kích hoạt</strong> gói cho khách hàng <strong>${safeName}</strong> (${safeEmail}). Không cần thao tác duyệt.`;

  const detailsHtml = `
    <div style="background-color: ${C.page}; border: 1px solid ${C.border}; border-radius: 8px; padding: 20px; margin: 20px 0; font-size: 14px; line-height: 1.5; color: ${C.strong};">
      <div style="margin-bottom: 8px;"><strong>Mã đơn hàng:</strong> <code style="background-color: ${C.borderFaint}; padding: 2px 6px; border-radius: 4px; font-family: monospace;">${order.orderCode}</code></div>
      <div style="margin-bottom: 8px;"><strong>Gói học:</strong> ${order.planKey.toUpperCase()} (${order.interval === "MONTH" ? "Tháng" : "Năm"})</div>
      <div style="margin-bottom: 8px;"><strong>Số tiền:</strong> ${order.amount.toLocaleString("vi-VN")} ₫</div>
    </div>
  `;

  return {
    to,
    subject,
    html: layout({
      heading,
      intro: intro + detailsHtml,
      cta: { label: "Xem Đơn Hàng", url: adminUrl },
      outro:
        "🔍 Hãy đối chiếu giao dịch này với sao kê ngân hàng. Nếu bạn KHÔNG thấy khoản tiền tương ứng, kiểm tra lại webhook ngay — có thể secret đã bị lộ.",
      footnote: `© ${BRAND} Admin System`,
      fallbackLabel: "Nếu nút trên không hoạt động, bạn có thể truy cập link trực tiếp dưới đây:",
    }),
    text: `Đơn hàng ${order.orderCode} đã TỰ ĐỘNG kích hoạt qua webhook VietQR.\nKhách hàng: ${user.email}\nSố tiền: ${order.amount.toLocaleString("vi-VN")} ₫\nGói: ${order.planKey}\nĐối chiếu sao kê và xem chi tiết tại: ${adminUrl}`,
  };
}

/**
 * Admin alert (D-472) when a VietQR transfer arrives for an order already
 * CANCELED (superseded by another plan), requiring manual reconciliation/refund.
 */
export function adminCanceledOrderPaymentEmail(
  to: string,
  order: { orderCode: string; receivedAmount: number; planKey: string; interval: string },
  user: { name?: string | null; email: string },
): EmailMessage {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const adminUrl = `${appUrl}/admin/orders?q=${encodeURIComponent(order.orderCode)}`;
  const safeCode = escapeHtml(order.orderCode);
  const safePlan = escapeHtml(order.planKey.toUpperCase());
  const subject = `[${BRAND}] Đơn đã huỷ ${order.orderCode} vẫn nhận chuyển khoản`;
  const heading = "Đơn đã huỷ vẫn nhận được chuyển khoản";
  const safeName = escapeHtml(user.name || "Chưa đặt tên");
  const safeEmail = escapeHtml(user.email);
  const amountText = `${order.receivedAmount.toLocaleString("vi-VN")} ₫`;
  const intro = `Đơn <code style="background-color: ${C.borderFaint}; padding: 2px 6px; border-radius: 4px; font-family: monospace;">${safeCode}</code> của khách hàng <strong>${safeName}</strong> (${safeEmail}) đã bị huỷ (bị thay bằng gói khác) nhưng vẫn nhận <strong>${amountText}</strong> — cần đối soát/hoàn tiền tay.`;

  const detailsHtml = `
    <div style="background-color: ${C.page}; border: 1px solid ${C.border}; border-radius: 8px; padding: 20px; margin: 20px 0; font-size: 14px; line-height: 1.5; color: ${C.strong};">
      <div style="margin-bottom: 8px;"><strong>Mã đơn hàng:</strong> <code style="background-color: ${C.borderFaint}; padding: 2px 6px; border-radius: 4px; font-family: monospace;">${safeCode}</code></div>
      <div style="margin-bottom: 8px;"><strong>Gói học:</strong> ${safePlan} (${order.interval === "MONTH" ? "Tháng" : "Năm"})</div>
      <div style="margin-bottom: 8px;"><strong>Số tiền nhận:</strong> ${amountText}</div>
    </div>
  `;

  return {
    to,
    subject,
    html: layout({
      heading,
      intro: intro + detailsHtml,
      cta: { label: "Xem Đơn Hàng", url: adminUrl },
      outro: "Vui lòng kiểm tra lịch sử gói của khách hàng để đối soát hoặc hoàn tiền tay.",
      footnote: `© ${BRAND} Admin System`,
      fallbackLabel: "Nếu nút trên không hoạt động, bạn có thể truy cập link trực tiếp dưới đây:",
    }),
    text: `Đơn ${order.orderCode} đã bị huỷ (bị thay bằng gói khác) nhưng vẫn nhận ${amountText} — cần đối soát/hoàn tiền tay.\nKhách hàng: ${user.email}\nGói: ${order.planKey}\nXem chi tiết tại: ${adminUrl}`,
  };
}

/**
 * Ownership-transfer invite (D-263). Unlike the co-teacher invite (bell only),
 * a transfer is irreversible, so it also leaves a trace outside the app.
 * Brand is the RECIPIENT's, so the link host matches where they signed up.
 */
export function ownerTransferInviteEmail(
  to: string,
  input: { courseTitle: string; fromName: string; url: string; expiresAt: Date },
  brand: BrandConfig = getBrand(),
): EmailMessage {
  const course = escapeHtml(input.courseTitle);
  const from = escapeHtml(input.fromName);
  const deadline = input.expiresAt.toLocaleDateString("vi-VN");
  return {
    to,
    subject: `[${brand.email.name}] Lời mời nhận quyền sở hữu khoá học "${input.courseTitle}"`,
    html: layout({
      heading: "Lời mời nhận quyền sở hữu khoá học",
      intro: `<strong>${from}</strong> muốn chuyển quyền sở hữu khoá học <strong>${course}</strong> cho bạn. Hãy xem kỹ những thay đổi sẽ xảy ra trước khi đồng ý — sau khi nhận, khoá học thuộc về bạn và các tính năng của khoá sẽ được tính theo gói của bạn. Lời mời hết hạn ngày ${deadline}.`,
      cta: { label: "Xem lời mời", url: input.url },
      outro: "Nếu bạn không mong đợi lời mời này, hãy bỏ qua email — lời mời sẽ tự hết hạn.",
      footnote: `© ${brand.email.name}`,
      fallbackLabel: "Hoặc mở liên kết này:",
      brandName: brand.email.name,
      brandPrimary: brand.ramps.primary[600],
    }),
    text: `${input.fromName} muốn chuyển quyền sở hữu khoá học "${input.courseTitle}" cho bạn. Xem lời mời: ${input.url} (hết hạn ${deadline})`,
  };
}

/** Transactional subscription expiry / grace reminder email (D-471, D-472). */
export function subscriptionExpiryEmail(
  to: string,
  input: ExpiryCopyInput & { name: string; url: string },
  brand: BrandConfig = getBrand(),
): EmailMessage {
  const copy = expiryEmailCopy(input, vi.notifications.expiry);
  const safeName = escapeHtml(input.name || "bạn");
  const usageHtml = copy.usage ? `<br><br>${escapeHtml(copy.usage)}` : "";
  const intro = `Chào <strong>${safeName}</strong>,<br>${escapeHtml(copy.body)}${usageHtml}`;

  return {
    to,
    subject: `[${brand.email.name}] ${copy.title}`,
    html: layout({
      heading: escapeHtml(copy.title),
      intro,
      cta: { label: copy.ctaLabel, url: input.url },
      outro: copy.footer,
      footnote: `© ${brand.email.name}`,
      fallbackLabel: "Hoặc mở liên kết này:",
      brandName: brand.email.name,
      brandPrimary: brand.ramps.primary[600],
    }),
    text: [copy.body, copy.usage, input.url].filter(Boolean).join("\n\n"),
  };
}

/** Result of a transfer, sent to the OUTGOING owner. */
export function ownerTransferResultEmail(
  to: string,
  input: { courseTitle: string; toName: string; accepted: boolean; keepAsCoTeacher: boolean },
  brand: BrandConfig = getBrand(),
): EmailMessage {
  const course = escapeHtml(input.courseTitle);
  const who = escapeHtml(input.toName);
  const heading = input.accepted
    ? "Khoá học đã được chuyển giao"
    : "Lời mời chuyển giao bị từ chối";
  const intro = input.accepted
    ? `<strong>${who}</strong> đã nhận quyền sở hữu khoá học <strong>${course}</strong>. ${
        input.keepAsCoTeacher
          ? "Bạn vẫn ở lại khoá học với vai trò giáo viên phụ."
          : "Bạn không còn quyền truy cập khoá học này."
      }`
    : `<strong>${who}</strong> đã từ chối nhận quyền sở hữu khoá học <strong>${course}</strong>. Khoá học vẫn thuộc về bạn.`;
  return {
    to,
    subject: `[${brand.email.name}] ${heading}: "${input.courseTitle}"`,
    html: layout({
      heading,
      intro,
      outro: input.accepted
        ? "Lưu ý: ảnh bạn đã tải lên vẫn nằm trong thư viện của bạn — nếu xoá, ảnh trong bài học của khoá sẽ hỏng."
        : "Bạn có thể gửi lại lời mời cho một giáo viên khác bất cứ lúc nào.",
      footnote: `© ${brand.email.name}`,
      brandName: brand.email.name,
      brandPrimary: brand.ramps.primary[600],
    }),
    text: `${heading}: "${input.courseTitle}" — ${input.toName}`,
  };
}

function formatIncidentLabel(key: string): string {
  if (key === "db") return "Cơ sở dữ liệu không trả lời";
  if (key === "logdir") return "Thư mục log không ghi được";
  if (key.startsWith("cron:")) {
    const parts = key.split(":");
    const name = parts[1] ?? "";
    const state = parts[2] ?? "";
    if (state === "failed") return `Cron ${name} hỏng`;
    if (state === "overdue") return `Cron ${name} quá giờ`;
    if (state === "hung") return `Cron ${name} treo`;
    return `Cron ${name} (${state})`;
  }
  return key;
}

export function healthIncidentEmail(
  to: string,
  opts: { opened: string[]; closed: string[]; appUrl?: string },
): EmailMessage {
  const appUrl = opts.appUrl ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const healthUrl = `${appUrl}/admin/health`;

  const opened = opts.opened;
  const closed = opts.closed;

  const isRecoveredOnly = opened.length === 0 && closed.length > 0;
  const subject = isRecoveredOnly
    ? `[${BRAND}] Sự cố hệ thống đã được xử lý (đã ổn lại)`
    : `[${BRAND}] Cảnh báo sự cố hệ thống (${opened.length} sự cố)`;

  const heading = isRecoveredOnly ? "Sự cố hệ thống đã ổn lại" : "Cảnh báo sự cố hệ thống";

  let bodyHtml = "";
  let bodyText = "";

  if (opened.length > 0) {
    bodyHtml += `<p style="font-size: 15px; line-height: 1.6; color: ${C.heading}; margin: 0 0 8px 0; font-weight: 600;">Phát hiện sự cố mới:</p><ul style="margin: 0 0 16px 0; padding-left: 20px; color: ${C.body}; font-size: 14px; line-height: 1.6;">`;
    bodyText += "Sự cố mới:\n";
    for (const key of opened) {
      const label = formatIncidentLabel(key);
      bodyHtml += `<li><strong>${escapeHtml(label)}</strong></li>`;
      bodyText += `- ${label}\n`;
    }
    bodyHtml += `</ul>`;
  }

  if (closed.length > 0) {
    bodyHtml += `<p style="font-size: 15px; line-height: 1.6; color: ${C.heading}; margin: 0 0 8px 0; font-weight: 600;">Sự cố đã được xử lý (đã ổn lại):</p><ul style="margin: 0 0 16px 0; padding-left: 20px; color: ${C.body}; font-size: 14px; line-height: 1.6;">`;
    bodyText += "Sự cố đã ổn lại:\n";
    for (const key of closed) {
      const label = formatIncidentLabel(key);
      bodyHtml += `<li>${escapeHtml(label)}</li>`;
      bodyText += `- ${label}\n`;
    }
    bodyHtml += `</ul>`;
  }

  return {
    to,
    subject,
    html: layout({
      heading,
      intro: bodyHtml,
      cta: { label: "Xem tình trạng hệ thống", url: healthUrl },
      outro: "Thông báo tự động từ cron health-check mỗi 15 phút.",
      footnote: `© ${BRAND} System Health`,
      fallbackLabel: "Xem chi tiết tại link dưới đây:",
    }),
    text: `${heading}\n\n${bodyText}\nXem chi tiết tại: ${healthUrl}`,
  };
}

export function errorBulletinEmail(
  to: string,
  opts: {
    groups: ErrorGroup[];
    issues?: Map<
      string,
      {
        status: "OPEN" | "RESOLVED" | "IGNORED";
        resolvedAt: Date | null;
        resolvedVersion?: string | null;
      }
    >;
    appUrl?: string;
  },
): EmailMessage {
  const appUrl = opts.appUrl ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const { groups, issues } = opts;

  const subject = `[${BRAND}] Bản tin lỗi hệ thống (${groups.length} lỗi cần xem)`;
  const heading = "Bản tin lỗi hệ thống (500)";

  let listHtml = `<div style="margin: 20px 0;">`;
  let listText = "";

  for (const group of groups) {
    const issue = issues?.get(group.fp) ?? null;
    const status = deriveStatus(issue, new Date(group.lastSeen));

    let statusText = "Mới";
    let extraVersionInfo = "";

    if (status === "regressed") {
      statusText = "Tái phát";
      const resolvedV = issue?.resolvedVersion;
      const currentV = group.latest?.version;
      if (resolvedV && currentV) {
        extraVersionInfo = ` (đã sửa ở ${resolvedV}, tái phát ở ${currentV})`;
      } else if (resolvedV) {
        extraVersionInfo = ` (đã sửa ở ${resolvedV})`;
      }
    }

    const detailUrl = `${appUrl}/admin/health/errors/${group.fp}`;
    const safeMsg = escapeHtml(group.msg);
    const safeRoute = group.route ? escapeHtml(group.route) : null;
    const safeExtra = escapeHtml(extraVersionInfo);

    listHtml += `
      <div style="background-color: ${C.page}; border: 1px solid ${C.border}; border-radius: 8px; padding: 16px; margin-bottom: 12px; font-size: 14px; line-height: 1.5; color: ${C.strong};">
        <div style="margin-bottom: 6px;">
          <span style="display: inline-block; padding: 2px 8px; border-radius: 4px; font-weight: 600; font-size: 12px; background-color: ${status === "regressed" ? "#fee2e2" : "#fef3c7"}; color: ${status === "regressed" ? "#991b1b" : "#92400e"};">
            ${statusText}${safeExtra}
          </span>
          <span style="color: ${C.muted}; font-size: 12px; margin-left: 8px;">${group.count} lần</span>
          ${safeRoute ? `<span style="color: ${C.muted}; font-size: 12px; margin-left: 8px; font-family: monospace;">${safeRoute}</span>` : ""}
        </div>
        <div style="font-family: monospace; font-size: 13px; color: ${C.heading}; margin-bottom: 8px; word-break: break-all;">
          ${safeMsg}
        </div>
        <div style="font-size: 12px;">
          <a href="${detailUrl}" style="color: ${C.primary}; text-decoration: none; font-weight: 600;">Xem chi tiết lỗi &rarr;</a>
        </div>
      </div>
    `;

    listText += `- [${statusText}${extraVersionInfo}] ${group.msg} (${group.count} lần, route: ${group.route ?? "N/A"})\n  Chi tiết: ${detailUrl}\n\n`;
  }

  listHtml += `</div>`;

  const intro = `<p style="font-size: 15px; line-height: 1.6; color: ${C.body}; margin: 0 0 16px 0;">Hệ thống ghi nhận <strong>${groups.length}</strong> lỗi mới hoặc tái phát cần kiểm tra:</p>${listHtml}`;

  return {
    to,
    subject,
    html: layout({
      heading,
      intro,
      cta: { label: "Mở danh sách lỗi", url: `${appUrl}/admin/health?tab=errors` },
      outro:
        "Bản tin tự động gửi từ cron health-check mỗi 15 phút khi có lỗi 500 mới hoặc tái phát.",
      footnote: `© ${BRAND} System Health`,
      fallbackLabel: "Xem danh sách lỗi tại link dưới đây:",
    }),
    text: `${heading}\n\n${listText}\nQuản lý tại: ${appUrl}/admin/health?tab=errors`,
  };
}

/**
 * Sent to a user when sign-ins across distinct IP addresses in 24 hours exceed
 * their plan's device limit. Contains both Vietnamese and English copy and points
 * to the password change page at /account/security.
 */
export function loginWarningEmail(
  to: string,
  data: { deviceCount: number; limit: number; planName: string; appUrl: string },
): EmailMessage {
  const accountSecurityUrl = `${data.appUrl}/account/security`;
  const safePlanName = escapeHtml(data.planName);
  const subject = `[${BRAND}] Cảnh báo đăng nhập / Sign-in warning`;
  const heading = "Cảnh báo đăng nhập tài khoản / Sign-in Warning";

  const viText = `Tài khoản của bạn đăng nhập từ <strong>${data.deviceCount} thiết bị trong 24 giờ</strong>, vượt giới hạn <strong>${data.limit} thiết bị</strong> của gói <strong>${safePlanName}</strong>. Nếu không phải bạn, hãy đổi mật khẩu ngay để bảo vệ tài khoản.`;
  const enText = `Your account was signed in from <strong>${data.deviceCount} devices in the last 24 hours</strong>, exceeding the device limit of <strong>${data.limit}</strong> for the <strong>${safePlanName}</strong> plan. If this was not you, please change your password immediately to protect your account.`;

  const detailsHtml = `
    <div style="background-color: ${C.page}; border: 1px solid ${C.border}; border-radius: 8px; padding: 20px; margin: 20px 0; font-size: 14px; line-height: 1.6; color: ${C.strong};">
      <div style="margin-bottom: 16px;">
        <p style="margin: 0 0 8px 0; font-weight: 600; color: ${C.primary};">Tiếng Việt:</p>
        <p style="margin: 0;">${viText}</p>
      </div>
      <div style="border-top: 1px dashed ${C.border}; padding-top: 16px;">
        <p style="margin: 0 0 8px 0; font-weight: 600; color: ${C.primary};">English:</p>
        <p style="margin: 0;">${enText}</p>
      </div>
    </div>
  `;

  return {
    to,
    subject,
    html: layout({
      heading,
      intro: detailsHtml,
      cta: { label: "Đổi mật khẩu / Change password", url: accountSecurityUrl },
      outro:
        "Nếu bạn vừa đăng nhập từ nhiều mạng hoặc thiết bị khác nhau, bạn có thể bỏ qua cảnh báo này.",
      footnote: `© ${BRAND} Account Security`,
      fallbackLabel: "Nếu nút trên không hoạt động, bạn có thể truy cập link trực tiếp dưới đây:",
    }),
    text:
      `CẢNH BÁO ĐĂNG NHẬP / SIGN-IN WARNING\n\n` +
      `Tài khoản của bạn đăng nhập từ ${data.deviceCount} thiết bị trong 24 giờ, vượt giới hạn ${data.limit} thiết bị của gói ${data.planName}. Nếu không phải bạn, hãy đổi mật khẩu ngay.\n\n` +
      `Your account was signed in from ${data.deviceCount} devices in the last 24 hours, exceeding the device limit of ${data.limit} for the ${data.planName} plan. If this was not you, please change your password immediately.\n\n` +
      `Đổi mật khẩu / Change password: ${accountSecurityUrl}`,
  };
}
