/**
 * Trích xuất IP đầu tiên từ x-forwarded-for (khuôn device-link/route.ts:21).
 * Không có header hoặc rỗng ⇒ 'anonymous'.
 */
export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  return first || "anonymous";
}
