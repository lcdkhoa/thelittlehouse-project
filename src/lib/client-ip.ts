/**
 * Trích xuất IP client thật khi app chạy sau cloudflared (D-443 M1).
 * Cloudflare ưu tiên `cf-connecting-ip`; với `x-forwarded-for`, Cloudflare nối
 * IP thật vào cuối (phần tử đầu do client giả lập được).
 * Không có header hoặc rỗng ⇒ 'anonymous'.
 */
export function clientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;

  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    const last = parts.at(-1);
    if (last) return last;
  }

  return "anonymous";
}
