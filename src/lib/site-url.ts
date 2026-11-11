/**
 * Trả về URL gốc của trang web (D-444).
 * Kế thừa logic từ `src/app/sitemap.ts:8-11`.
 */
export function siteBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "http://thelittlehouse.lcdkhoa.com")
  );
}
