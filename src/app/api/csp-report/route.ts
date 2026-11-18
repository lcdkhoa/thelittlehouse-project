import { clientIp } from "@/lib/client-ip";
import { logEvent } from "@/lib/observability";
import { createMemoryLimiter } from "@/lib/memory-rate-limit";

/**
 * Nhận báo cáo vi phạm CSP Report-Only (D-457 H4). Công khai: trình duyệt gửi
 * báo cáo không kèm phiên. MỌI nhánh trả 204 rỗng để người gửi không học được
 * gì. Chỉ một dòng log hằng số, và chỉ ghi: chỉ thị, origin của tài nguyên bị
 * chặn, pathname của trang. Không bao giờ ghi query (token `?share=` nằm ở đó),
 * URL đầy đủ hay `script-sample`.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8192;
const MAX_LABEL_CHARS = 256;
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
    let out = url.origin !== "null" ? url.origin : url.protocol.replace(/:$/, "") || "unknown";
    if (out.length > MAX_LABEL_CHARS) out = out.slice(0, MAX_LABEL_CHARS);
    return out;
  } catch {
    return "unknown";
  }
}

/** Chỉ pathname của trang: không query, không hash. */
function pageLabel(raw: unknown): string {
  if (typeof raw !== "string" || raw.length === 0) return "unknown";
  try {
    let out = new URL(raw).pathname || "/";
    if (out.length > MAX_LABEL_CHARS) out = out.slice(0, MAX_LABEL_CHARS);
    return out;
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

/** In-process limiter pinned on globalThis so it survives hot reloads. */
function getCspReportLimiter() {
  const g = globalThis as unknown as {
    __cspReportLimiter?: ReturnType<typeof createMemoryLimiter>;
  };
  if (!g.__cspReportLimiter) {
    g.__cspReportLimiter = createMemoryLimiter({ maxKeys: 10_000 });
  }
  return g.__cspReportLimiter;
}

/** Exported for tests to reset the limiter between runs. */
export function __resetCspReportLimiterForTests(): void {
  const g = globalThis as unknown as {
    __cspReportLimiter?: ReturnType<typeof createMemoryLimiter>;
  };
  delete g.__cspReportLimiter;
}

export async function POST(req: Request): Promise<Response> {
  const ip = clientIp(req);
  const limiter = getCspReportLimiter();

  // Rate limit: 30 reports per IP per 60 seconds.
  if (!limiter.hit(`ip:${ip}`, 30, 60)) {
    return NO_CONTENT();
  }

  // Body size check: if content-length header exceeds cap, reject without reading.
  const contentLength = req.headers.get("content-length");
  if (contentLength !== null) {
    const len = Number.parseInt(contentLength, 10);
    if (!Number.isNaN(len) && len > MAX_BODY_BYTES) {
      return NO_CONTENT();
    }
  }

  // Read body with a reader, stop as soon as we exceed the cap.
  let bodyText = "";
  if (req.body) {
    const reader = req.body.getReader();
    const decoder = new TextDecoder();
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > MAX_BODY_BYTES) {
          await reader.cancel();
          return NO_CONTENT();
        }
        bodyText += decoder.decode(value, { stream: true });
      }
      bodyText += decoder.decode(); // flush
    } catch {
      // If reading fails, treat as no body.
      return NO_CONTENT();
    }
  }

  if (bodyText.length === 0) {
    return NO_CONTENT();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return NO_CONTENT();
  }

  const v = extract(parsed);
  if (v) {
    const dedupeKey = `seen:${v.directive}|${v.blocked}|${v.page}`;
    if (limiter.claim(dedupeKey, 600)) {
      logEvent("info", "api", "csp report-only violation", {
        directive: v.directive,
        blocked: v.blocked,
        page: v.page,
      });
    }
  }
  return NO_CONTENT();
}
