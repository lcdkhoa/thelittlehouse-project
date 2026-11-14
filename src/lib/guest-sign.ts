import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/**
 * Tách khoá con từ BETTER_AUTH_SECRET và nhãn purpose.
 * Thiếu biến môi trường ⇒ ném lỗi để người gọi fail-safe.
 */
function getDerivedKey(purpose: string): Buffer {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw new Error("BETTER_AUTH_SECRET is not configured");
  }
  return createHmac("sha256", secret).update(`lh-guest:${purpose}`).digest();
}

/**
 * Ký HMAC-SHA256 cho payload của khách.
 * Định dạng: base64url(payload).sig
 */
export function signGuest(
  payload: Record<string, unknown>,
  purpose: string,
  ttlSec?: number,
): string {
  const key = getDerivedKey(purpose);
  const data =
    ttlSec != null ? { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec } : { ...payload };

  const payloadBase64 = Buffer.from(JSON.stringify(data), "utf-8").toString("base64url");
  const sig = createHmac("sha256", key).update(payloadBase64).digest("base64url");
  return `${payloadBase64}.${sig}`;
}

/**
 * Xác thực token khách bằng timingSafeEqual.
 * Hết hạn, sai chữ ký, sai purpose, thiếu secret ⇒ null.
 */
export function verifyGuest<T>(token: string | null | undefined, purpose: string): T | null {
  if (!token || typeof token !== "string") return null;
  if (!process.env.BETTER_AUTH_SECRET) return null;

  try {
    const lastDot = token.lastIndexOf(".");
    if (lastDot === -1) return null;

    const payloadBase64 = token.slice(0, lastDot);
    const sig = token.slice(lastDot + 1);

    const key = getDerivedKey(purpose);
    const expectedSig = createHmac("sha256", key).update(payloadBase64).digest("base64url");

    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);

    if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const jsonStr = Buffer.from(payloadBase64, "base64url").toString("utf-8");
    const data = JSON.parse(jsonStr);
    if (!data || typeof data !== "object") return null;

    if (typeof data.exp === "number" && Date.now() / 1000 > data.exp) {
      return null;
    }

    return data as T;
  } catch {
    return null;
  }
}

export function guestUnlockCookieName(courseId: string): string {
  return `lh-guest-unlock-${courseId}`;
}

export async function readGuestUnlockedIds(
  courseId: string,
  guestToken: string,
): Promise<Set<string>> {
  if (!guestToken) return new Set();
  const raw = (await cookies()).get(guestUnlockCookieName(courseId))?.value;
  if (!raw) return new Set();

  const data = verifyGuest<{ courseId?: string; token?: string; ids?: string[] }>(raw, "unlock");
  if (
    !data ||
    data.courseId !== courseId ||
    data.token !== guestToken ||
    !Array.isArray(data.ids)
  ) {
    return new Set();
  }

  return new Set(data.ids.filter((id): id is string => typeof id === "string"));
}
