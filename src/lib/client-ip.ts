/**
 * Trích xuất IP client thật khi app chạy sau cloudflared (D-443 M1).
 * Cloudflare ưu tiên `cf-connecting-ip`; với `x-forwarded-for`, Cloudflare nối
 * IP thật vào cuối (phần tử đầu do client giả lập được).
 */
export function pickClientIp(
  cfConnectingIp: string | null | undefined,
  forwardedFor: string | null | undefined,
): string | undefined {
  const cf = cfConnectingIp?.trim();
  if (cf) return cf;

  if (forwardedFor) {
    const parts = forwardedFor
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    const last = parts.at(-1);
    if (last) return last;
  }

  return undefined;
}

/**
 * Trả về IP client từ `Request`, hoặc `'anonymous'` nếu không có header hoặc rỗng.
 */
export function clientIp(req: Request): string {
  return (
    pickClientIp(req.headers.get("cf-connecting-ip"), req.headers.get("x-forwarded-for")) ??
    "anonymous"
  );
}

/**
 * Trả về IP client từ `Headers` (dùng trong Server Components), hoặc `'anonymous'`.
 */
export function clientIpFromHeaders(h: Headers): string {
  return pickClientIp(h.get("cf-connecting-ip"), h.get("x-forwarded-for")) ?? "anonymous";
}
