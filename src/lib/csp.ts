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
    // Khối video sẵn có (VideoEmbed.tsx:26,31) — thiếu là chết tính năng đang chạy.
    "https://www.youtube-nocookie.com",
    "https://player.vimeo.com",
    ...hosts.map((h) => `https://${h}`),
    // Nhiều nguồn phục vụ nội dung qua subdomain (vd. www.geogebra.org).
    ...hosts.map((h) => `https://*.${h}`),
  ].join(" ");

  return [`frame-src ${frameSrc}`, "frame-ancestors 'self'"].join("; ");
}
