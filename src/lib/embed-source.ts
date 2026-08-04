import { EMBED_ALLOWLIST, type EmbedSource } from "@/configs/embed-allowlist";

/** Host khớp chính xác hoặc là subdomain thật sự (chặn phet.colorado.edu.evil.com). */
function hostMatches(hostname: string, allowed: string): boolean {
  return hostname === allowed || hostname.endsWith(`.${allowed}`);
}

/**
 * URL người dùng dán → nguồn trong allowlist + URL nhúng đã chuẩn hoá.
 * null nếu: URL hỏng, không phải https, domain ngoài allowlist, hoặc nguồn chưa
 * `verified`. Dùng CHUNG cho editor, renderer học sinh và validate server —
 * đừng viết bản sao thứ hai (spec §6).
 */
export function resolveEmbedSource(raw: string): { source: EmbedSource; embedUrl: string } | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  // Credentials trong URL (https://user:pass@host/…) là mồi phishing kinh điển:
  // học sinh nhìn thấy phần trước @ và tưởng đó là tên miền. Từ chối thẳng.
  if (u.username || u.password) return null;

  const source = EMBED_ALLOWLIST.find(
    (s) => s.verified && s.hosts.some((h) => hostMatches(u.hostname, h)),
  );
  if (!source) return null;

  const embedUrl = source.toEmbedUrl ? source.toEmbedUrl(u) : u.toString();
  if (!embedUrl) return null;
  return { source, embedUrl };
}

/** Mọi host của nguồn đã xác minh — nguồn sự thật để sinh CSP frame-src. */
export function embedHosts(): string[] {
  return EMBED_ALLOWLIST.filter((s) => s.verified).flatMap((s) => [...s.hosts]);
}
