import { jwtVerify } from "jose";
import { z } from "zod";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { auth } from "@/lib/auth-server";
import { clientIp } from "@/lib/client-ip";
import { DomainError } from "@/lib/domain-error";
import { DEVICE_COOKIE } from "@/lib/login-events";
import { enforceRateLimit } from "@/lib/rate-limit";
import { safeNextPath } from "@/lib/safe-next";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const verifyEmailSchema = z.object({
  token: z.string().min(1).max(4096),
  password: z.string().min(1).max(128),
  next: z.string().max(2048).optional(),
});

/** Tách header `cookie` của request thành map tên → giá trị (cookie đầu tiên thắng). */
function parseCookies(req: Request): Map<string, string> {
  const cookies = new Map<string, string>();
  const header = req.headers.get("cookie");
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    if (!name || cookies.has(name)) continue;
    cookies.set(name, part.slice(eq + 1).trim());
  }
  return cookies;
}

/**
 * POST /api/account/verify-email — xác thực email bằng token trong link VÀ mật
 * khẩu lúc đăng ký. Token chứng minh quyền sở hữu hộp thư; mật khẩu chứng minh
 * người gọi đúng là chủ tài khoản, nên link bị lộ một mình không đủ để đăng nhập.
 *
 * Endpoint công khai: không cần session và không đọc cookie sẵn có — phiên mới
 * chỉ do Better Auth tạo ra (autoSignInAfterVerification) trong response.
 */
export async function POST(req: Request) {
  try {
    const body = verifyEmailSchema.parse(await req.json().catch(() => ({})));

    // Chặn dò token trước khi tốn công giải mã / tra DB.
    // 30 lượt/15' mỗi IP: một lớp học sau NAT của trường phải đăng ký được bằng
    // cùng một IP; chốt mật khẩu là bucket theo email ngay bên dưới.
    await enforceRateLimit(clientIp(req), {
      name: "verify-email-ip",
      limit: 30,
      windowSec: 900,
    });

    const ctx = await auth.$context;

    // Cùng cách Better Auth xác minh token của chính nó: HS256 với ctx.secret.
    let email: string | undefined;
    try {
      const { payload } = await jwtVerify(body.token, new TextEncoder().encode(ctx.secret), {
        algorithms: ["HS256"],
      });
      // Token đổi email ký bằng cùng secret nhưng không thuộc phạm vi endpoint này.
      if (
        typeof payload.email === "string" &&
        payload.email.length > 0 &&
        typeof payload.updateTo === "undefined"
      ) {
        email = payload.email;
      }
    } catch {
      // Hết hạn, sai chữ ký, hỏng định dạng — mọi trường hợp đều là link không hợp lệ.
    }
    if (!email) throw new DomainError("VERIFY_LINK_INVALID", 400);

    await enforceRateLimit(email, {
      name: "verify-email-email",
      limit: 5,
      windowSec: 900,
    });

    const found = await ctx.internalAdapter.findUserByEmail(email, { includeAccounts: true });
    if (!found) throw new DomainError("VERIFY_LINK_INVALID", 400);
    if (found.user.emailVerified) throw new DomainError("ALREADY_VERIFIED", 409);

    const cred = found.accounts.find((a) => a.providerId === "credential");
    if (
      !cred?.password ||
      !(await ctx.password.verify({ hash: cred.password, password: body.password }))
    ) {
      throw new DomainError("VERIFY_PASSWORD_WRONG", 400, "password");
    }

    // Chỉ chuyển tiếp những gì audit trail cần — KHÔNG BAO GIỜ kèm cookie phiên
    // của một tài khoản khác đang đăng nhập trên máy này. `headers` (không phải
    // `request`) để before-hook vẫn cho gọi in-process.
    const safeHeaders = new Headers();
    for (const name of ["user-agent", "cf-connecting-ip", "x-forwarded-for"]) {
      const value = req.headers.get(name);
      if (value) safeHeaders.set(name, value);
    }
    const deviceId = parseCookies(req).get(DEVICE_COOKIE);
    if (deviceId) safeHeaders.set("cookie", `${DEVICE_COOKIE}=${deviceId}`);

    const baResponse = await auth.api.verifyEmail({
      query: { token: body.token },
      headers: safeHeaders,
      asResponse: true,
    });
    if (!baResponse.ok) {
      // session.create.before ném APIError("FORBIDDEN", { code: "TEMP_PASSWORD_EXPIRED" })
      // được better-call chuyển thành Response 403; giữ nguyên mã lỗi thay vì
      // gộp vào VERIFY_LINK_INVALID.
      const baBody = (await baResponse.json().catch(() => null)) as { code?: string } | null;
      if (baBody?.code === "TEMP_PASSWORD_EXPIRED") {
        throw new DomainError("TEMP_PASSWORD_EXPIRED", 403);
      }
      throw new DomainError("VERIFY_LINK_INVALID", 400);
    }

    const res = jsonOk({ next: safeNextPath(body.next) ?? "/" });
    // nextCookies có thể đã ghi cùng cookie; Set-Cookie trùng là vô hại và bản
    // sao chép tường minh này giữ route độc lập với plugin đó.
    for (const cookie of baResponse.headers.getSetCookie()) {
      res.headers.append("set-cookie", cookie);
    }
    return res;
  } catch (err) {
    return handleApiError(err, "POST /api/account/verify-email", req);
  }
}
