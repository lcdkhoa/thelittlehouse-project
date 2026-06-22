import type { EmailMessage } from "./types";

/**
 * Transactional email templates (bilingual vi/en, Lumen-styled inline so they
 * render in any mail client). Each returns a full {@link EmailMessage}; the auth
 * server passes the result to `sendEmail`. Keep copy short — these are functional.
 */

const BRAND = "Little House";
// Lumen tokens (inlined — email clients can't read our theme).
const INK = "#1B1D33";
const MUTED = "#5A6184";
const INDIGO = "#4F46E5";
const SURFACE = "#F7F8FC";
const BORDER = "#E2E5F1";

function layout(opts: {
  heading: string;
  intro: string;
  cta?: { label: string; url: string };
  outro: string;
  footnote: string;
}): string {
  const { heading, intro, cta, outro, footnote } = opts;
  return `<!doctype html>
<html><body style="margin:0;padding:0;background:${SURFACE};">
  <div style="max-width:520px;margin:0 auto;padding:40px 24px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;color:${INK};">
    <div style="background:#fff;border:1px solid ${BORDER};border-radius:20px;padding:32px;">
      <div style="font-weight:800;font-size:20px;color:${INDIGO};margin-bottom:24px;">${BRAND}</div>
      <h1 style="font-size:22px;font-weight:800;margin:0 0 16px;line-height:1.3;">${heading}</h1>
      <p style="font-size:15px;line-height:1.7;color:${MUTED};margin:0 0 24px;">${intro}</p>
      ${
        cta
          ? `<a href="${cta.url}" style="display:inline-block;background:${INDIGO};color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 24px;border-radius:10px;">${cta.label}</a>
      <p style="font-size:13px;line-height:1.6;color:${MUTED};margin:20px 0 0;word-break:break-all;">${cta.url}</p>`
          : ""
      }
      <p style="font-size:13px;line-height:1.6;color:${MUTED};margin:24px 0 0;">${outro}</p>
    </div>
    <p style="font-size:12px;color:${MUTED};text-align:center;margin:20px 0 0;">${footnote}</p>
  </div>
</body></html>`;
}

export function verificationEmail(to: string, url: string): EmailMessage {
  return {
    to,
    subject: `${BRAND} — Xác minh email / Verify your email`,
    html: layout({
      heading: "Xác minh email của bạn · Verify your email",
      intro:
        "Cảm ơn bạn đã đăng ký. Nhấn nút bên dưới để xác minh địa chỉ email và kích hoạt tài khoản.<br/><br/>Thanks for signing up. Click the button below to verify your email and activate your account.",
      cta: { label: "Xác minh email · Verify", url },
      outro:
        "Liên kết hết hạn sau một thời gian ngắn. Nếu bạn không tạo tài khoản, hãy bỏ qua email này. · This link expires soon. If you didn't sign up, ignore this email.",
      footnote: `© ${BRAND}`,
    }),
    text: `Xác minh email / Verify your email:\n${url}\n\nNếu bạn không tạo tài khoản, hãy bỏ qua email này. / If you didn't sign up, ignore this email.`,
  };
}

export function magicLinkEmail(to: string, url: string): EmailMessage {
  return {
    to,
    subject: `${BRAND} — Liên kết đăng nhập / Your sign-in link`,
    html: layout({
      heading: "Đăng nhập · Sign in",
      intro:
        "Nhấn nút bên dưới để đăng nhập. Không cần mật khẩu.<br/><br/>Click the button below to sign in. No password needed.",
      cta: { label: "Đăng nhập · Sign in", url },
      outro:
        "Liên kết chỉ dùng một lần và sẽ hết hạn sớm. Nếu bạn không yêu cầu, hãy bỏ qua. · One-time link, expires soon. If you didn't request it, ignore this email.",
      footnote: `© ${BRAND}`,
    }),
    text: `Liên kết đăng nhập / Sign-in link:\n${url}\n\nNếu bạn không yêu cầu, hãy bỏ qua. / If you didn't request this, ignore this email.`,
  };
}

export function resetPasswordEmail(to: string, url: string): EmailMessage {
  return {
    to,
    subject: `${BRAND} — Đặt lại mật khẩu / Reset your password`,
    html: layout({
      heading: "Đặt lại mật khẩu · Reset password",
      intro:
        "Nhấn nút bên dưới để chọn mật khẩu mới.<br/><br/>Click the button below to choose a new password.",
      cta: { label: "Đặt lại mật khẩu · Reset", url },
      outro:
        "Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này. · If you didn't request a reset, ignore this email.",
      footnote: `© ${BRAND}`,
    }),
    text: `Đặt lại mật khẩu / Reset password:\n${url}\n\nNếu bạn không yêu cầu, hãy bỏ qua. / If you didn't request this, ignore this email.`,
  };
}
