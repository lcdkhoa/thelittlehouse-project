// Đường dẫn TƯƠNG ĐỐI có chủ đích: file này được `next.config.ts` kéo vào, mà
// Next transpile config riêng và không hiểu alias `@/`. Đừng đổi sang `@/`.
import { embedHosts } from "../configs/embed-allowlist";

/**
 * CSP tối thiểu của app. CỐ Ý chỉ có frame-src + frame-ancestors:
 *  - frame-src: lớp thực thi THẬT cho allowlist nhúng (sandbox chỉ là lớp 2).
 *  - frame-ancestors 'self': chặn người khác nhúng ngược app (clickjacking).
 *
 * KHÔNG thêm script-src / style-src / default-src — Emotion inject inline
 * <style> và Next inject inline script cần nonce, thêm vào là vỡ toàn app
 * (spec 2026-08-04 §3.1). Đây là CSP đầu tiên của repo; mọi chỉ thị mới phải
 * được kiểm tay trên dev trước.
 */
export function buildContentSecurityPolicy(): string {
  const hosts = embedHosts();
  const frameSrc = [
    "'self'",
    // Xem trước chứng chỉ dựng iframe từ URL.createObjectURL(blob)
    // (CertificateSettings.tsx:166-169) ⇒ scheme blob: phải khai tường minh.
    "blob:",
    // Khối video trong bài đọc (VideoEmbed.tsx:26,31) — nocookie.
    "https://www.youtube-nocookie.com",
    // VideoLessonPlayer.tsx:724-729 đi đường KHÁC: YouTube IFrame API
    // (www.youtube.com/iframe_api → new YT.Player) dựng iframe ở www.youtube.com,
    // KHÔNG phải nocookie. Thiếu dòng này = bài học VIDEO hiện "This content is
    // blocked" (bug production 2026-08-04). Hai đường phát video khác nhau,
    // đừng giả định chỉ có VideoEmbed.
    "https://www.youtube.com",
    "https://player.vimeo.com",
    ...hosts.map((h) => `https://${h}`),
    // Nhiều nguồn phục vụ nội dung qua subdomain (vd. www.geogebra.org).
    ...hosts.map((h) => `https://*.${h}`),
  ].join(" ");

  return [`frame-src ${frameSrc}`, "frame-ancestors 'self'"].join("; ");
}

const NONCE_SHAPE = /^[A-Za-z0-9+/=]{16,}$/;

/**
 * Chính sách script ở chế độ Report-Only (D-457 H4). Chỉ BÁO CÁO, không chặn:
 * enforce là quyết định riêng của owner sau khi đọc báo cáo production.
 * `'strict-dynamic'` tin script đã có nonce (kể cả YouTube IFrame API do bundle
 * của mình tạo). `https:` và `'unsafe-inline'` bị trình duyệt CSP3 bỏ qua khi có
 * nonce; giữ lại cho trình duyệt cũ. `'unsafe-eval'` chỉ ở dev (Next dev cần eval).
 */
export function buildScriptPolicy(nonce: string, opts: { dev: boolean }): string {
  if (!NONCE_SHAPE.test(nonce)) {
    throw new Error("buildScriptPolicy: nonce must be base64 of 16+ characters");
  }
  const scriptSrc = [
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    "https:",
    "'unsafe-inline'",
    ...(opts.dev ? ["'unsafe-eval'"] : []),
  ].join(" ");
  return [
    `script-src ${scriptSrc}`,
    "object-src 'none'",
    "base-uri 'self'",
    "report-uri /api/csp-report",
  ].join("; ");
}
