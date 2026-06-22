import { type NextRequest, NextResponse } from "next/server";

// Middleware to log visitor information for frontend routes
export function proxy(request: NextRequest) {
  const { nextUrl, headers, method } = request;

  // Use Next.js provided ip, fallback to headers if needed for advanced cases, but prioritize request.ip
  const ip =
    (request as unknown as { ip?: string }).ip ||
    headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    "unknown";

  // Helpful contextual fields for debugging in Vercel logs
  const userAgent = headers.get("user-agent") || "";
  const country = headers.get("x-vercel-ip-country") || "";
  const region = headers.get("x-vercel-ip-region") || "";
  const city = headers.get("x-vercel-ip-city") || "";

  // Only log lightweight summary; detailed info is included but concise
  // Note: console.* output from Edge middleware shows in Vercel logs
  console.log(
    JSON.stringify({
      type: "visit",
      method,
      path: nextUrl.pathname,
      ip,
      ua: userAgent,
      geo: { country, region, city },
    }),
  );

  return NextResponse.next();
}

// Run middleware for all non-static, non-API frontend paths
export const config = {
  matcher: [
    // Exclude Next.js internals and common static paths
    "/((?!_next/|favicon.ico|icon.ico|fonts/|images/|public/|api/).*)",
  ],
};
