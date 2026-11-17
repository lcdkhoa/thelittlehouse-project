import { clientIp } from "@/lib/client-ip";
import { logEvent } from "@/lib/observability";
import { enforceRateLimit } from "@/lib/rate-limit";

/**
 * Nhận báo cáo vi phạm CSP Report-Only (D-457 H4). Công khai: trình duyệt gửi
 * báo cáo không kèm phiên. MỌI nhánh trả 204 rỗng để người gửi không học được
 * gì. Chỉ một dòng log hằng số, và chỉ ghi: chỉ thị, origin của tài nguyên bị
 * chặn, pathname của trang. Không bao giờ ghi query (token `?share=` nằm ở đó),
 * URL đầy đủ hay `script-sample`.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_CHARS = 8192;
const NO_CONTENT = () => new Response(null, { status: 204 });
const KEYWORD = /^[a-z-]{1,40}$/;
const DIRECTIVE = /^[a-z-]{1,64}$/;

type Violation = {
  directive?: unknown;
  blocked?: unknown;
  page?: unknown;
};

/** Origin của URL tuyệt đối; từ khoá (inline, eval) giữ nguyên; URL mờ chỉ giữ scheme. */
function blockedLabel(raw: unknown): string {
  if (typeof raw !== "string" || raw.length === 0) return "unknown";
  if (KEYWORD.test(raw)) return raw;
  try {
    const url = new URL(raw);
    if (url.origin !== "null") return url.origin;
    return url.protocol.replace(/:$/, "") || "unknown";
  } catch {
    return "unknown";
  }
}

/** Chỉ pathname của trang: không query, không hash. */
function pageLabel(raw: unknown): string {
  if (typeof raw !== "string" || raw.length === 0) return "unknown";
  try {
    return new URL(raw).pathname || "/";
  } catch {
    return "unknown";
  }
}

function directiveLabel(raw: unknown): string {
  return typeof raw === "string" && DIRECTIVE.test(raw) ? raw : "unknown";
}

function fromFields(f: {
  effective?: unknown;
  violated?: unknown;
  blocked?: unknown;
  document?: unknown;
}): Violation {
  return {
    directive: directiveLabel(f.effective ?? f.violated),
    blocked: blockedLabel(f.blocked),
    page: pageLabel(f.document),
  };
}

/** Hai dạng: legacy `{ "csp-report": {…} }` và Reporting API `[{ type, body }]`. */
function extract(body: unknown): Violation | null {
  if (Array.isArray(body)) {
    const entry = body.find(
      (e): e is { type: string; body: Record<string, unknown> } =>
        typeof e === "object" && e !== null && (e as { type?: unknown }).type === "csp-violation",
    );
    const b = entry?.body;
    if (!b || typeof b !== "object") return null;
    return fromFields({
      effective: b.effectiveDirective,
      violated: b.violatedDirective,
      blocked: b.blockedURL,
      document: b.documentURL,
    });
  }
  if (body && typeof body === "object" && "csp-report" in body) {
    const r = (body as { "csp-report": Record<string, unknown> })["csp-report"];
    if (!r || typeof r !== "object") return null;
    return fromFields({
      effective: r["effective-directive"],
      violated: r["violated-directive"],
      blocked: r["blocked-uri"],
      document: r["document-uri"],
    });
  }
  return null;
}

export async function POST(req: Request): Promise<Response> {
  try {
    await enforceRateLimit(clientIp(req), { name: "csp-report", limit: 30, windowSec: 60 });
  } catch {
    // Quá tải (RateLimitError) hoặc store lỗi: báo cáo là thứ có thể bỏ, không bao
    // giờ trả lỗi cho người gửi.
    return NO_CONTENT();
  }

  const text = await req.text();
  if (text.length > MAX_BODY_CHARS) return NO_CONTENT();

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return NO_CONTENT();
  }

  const v = extract(parsed);
  if (v) {
    logEvent("warn", "api", "csp report-only violation", {
      directive: v.directive,
      blocked: v.blocked,
      page: v.page,
    });
  }
  return NO_CONTENT();
}
