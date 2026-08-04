/**
 * Allowlist các nguồn được phép nhúng vào thân bài đọc (spec
 * docs/superpowers/specs/2026-08-04-external-embed-block-design.md §5).
 *
 * Code-owned, dữ liệu thuần, KHÔNG có API ghi — thêm nguồn = một PR có review.
 *
 * QUY TẮC BẮT BUỘC trước khi đặt `verified: true`: mở URL nhúng THẬT trong một
 * trang HTML tối giản và xác nhận nó hiển thị được, rồi ghi URL đã thử vào
 * `note`. Header ở trang gốc KHÔNG đại diện cho URL nhúng (spec §3.2).
 */

export interface EmbedSource {
  /** Id ổn định, lưu trong node attrs để render nhãn nguồn. */
  id: string;
  /** Tên hiển thị cho giáo viên. */
  label: string;
  /** Host chấp nhận. Khớp chính xác hoặc là subdomain (".geogebra.org"). */
  hosts: readonly string[];
  /** false ⇒ resolver bỏ qua. Chỉ bật khi đã thử URL nhúng thật. */
  verified: boolean;
  /** Tỉ lệ khung mặc định (rộng / cao). */
  aspectRatio: number;
  /** Token sandbox bổ sung ngoài bộ mặc định. */
  sandboxExtra?: readonly string[];
  /** Chuẩn hoá URL người dùng dán sang URL nhúng. Trả null nếu không nhúng được. */
  toEmbedUrl?: (u: URL) => string | null;
  note: string;
}

export const EMBED_ALLOWLIST: readonly EmbedSource[] = [
  {
    id: "phet",
    label: "PhET Simulations",
    hosts: ["phet.colorado.edu"],
    verified: true,
    aspectRatio: 16 / 9,
    note:
      "Đã thử 2026-08-04: /sims/html/wave-interference/latest/wave-interference_en.html — " +
      "200, không X-Frame-Options, không frame-ancestors. CC-BY; có bản tiếng Việt (hậu tố _vi).",
  },
  {
    id: "geogebra",
    label: "GeoGebra",
    hosts: ["geogebra.org"],
    verified: true,
    aspectRatio: 4 / 3,
    note:
      "Đã thử 2026-08-04: https://www.geogebra.org/classic — 200; có CSP nhưng KHÔNG có " +
      "frame-ancestors nên không chặn nhúng.",
  },
  {
    id: "desmos",
    label: "Desmos",
    hosts: ["desmos.com"],
    verified: true,
    aspectRatio: 4 / 3,
    toEmbedUrl: (u) => {
      if (!u.searchParams.has("embed")) u.searchParams.set("embed", "");
      return u.toString();
    },
    note: "Đã thử 2026-08-04: /calculator/<hash>?embed — 200, không X-Frame-Options.",
  },
  {
    id: "scratch",
    label: "Scratch",
    hosts: ["scratch.mit.edu"],
    verified: true,
    aspectRatio: 4 / 3,
    toEmbedUrl: (u) => {
      const m = u.pathname.match(/^\/projects\/(\d+)(\/embed)?\/?$/);
      if (!m) return null;
      return `https://scratch.mit.edu/projects/${m[1]}/embed`;
    },
    note:
      "Đã thử 2026-08-04: /projects/10128407/embed — 200, không X-Frame-Options. " +
      "Trang project (/projects/<id>) KHÔNG nhúng được nên phải chuẩn hoá sang /embed.",
  },
  {
    id: "padlet",
    label: "Padlet",
    hosts: ["padlet.com"],
    verified: true,
    aspectRatio: 4 / 3,
    note: "Đã thử 2026-08-04: https://padlet.com/ — 200, chỉ CSP-Report-Only, không X-Frame-Options.",
  },
  // ── CHƯA XÁC MINH — resolver bỏ qua cho tới khi thử được URL nhúng thật. ──
  {
    id: "google-docs",
    label: "Google Docs / Slides / Sheets / Forms",
    hosts: ["docs.google.com"],
    verified: false,
    aspectRatio: 16 / 9,
    sandboxExtra: ["allow-forms"],
    note:
      "CHƯA XÁC MINH. Trang gốc docs.google.com trả X-Frame-Options: SAMEORIGIN (đo 2026-08-04); " +
      "đường nhúng là /embed hoặc ?embedded=true. Cần một link đã publish để thử, và khi bật " +
      "phải ràng buộc theo pathname chứ không phải domain trần.",
  },
  {
    id: "wordwall",
    label: "Wordwall",
    hosts: ["wordwall.net"],
    verified: false,
    aspectRatio: 4 / 3,
    note: "CHƯA XÁC MINH — mới thử trang chủ (200, không XFO), chưa thử URL trò chơi thật.",
  },
  {
    id: "quizizz",
    label: "Quizizz",
    hosts: ["quizizz.com"],
    verified: false,
    aspectRatio: 16 / 9,
    note: "CHƯA XÁC MINH — mới thử trang chủ, chưa thử URL quiz thật.",
  },
  {
    id: "genially",
    label: "Genially",
    hosts: ["view.genially.com"],
    verified: false,
    aspectRatio: 16 / 9,
    note: "CHƯA XÁC MINH — trang gốc redirect và trả X-Frame-Options: SAMEORIGIN; cần URL có id thật.",
  },
  {
    id: "codepen",
    label: "CodePen",
    hosts: ["codepen.io"],
    verified: false,
    aspectRatio: 16 / 9,
    note: "CHƯA XÁC MINH — curl không trả header cho /embed/ (2026-08-04).",
  },
  {
    id: "azota",
    label: "Azota",
    hosts: ["azota.vn"],
    verified: false,
    aspectRatio: 16 / 9,
    note:
      "CHƯA XÁC MINH — owner yêu cầu thêm (spec §9.5) nhưng hoãn sang pha sau (§9.7): " +
      "mới thử azota.vn và /de-thi (200, không XFO), chưa thử URL một đề thi thật.",
  },
] as const;

/**
 * Token sandbox mặc định. KHÔNG có allow-top-navigation / allow-popups /
 * allow-downloads / allow-modals (spec §3.1).
 */
export const EMBED_SANDBOX_BASE = ["allow-scripts", "allow-same-origin"] as const;

/**
 * Mọi host của nguồn đã xác minh — nguồn sự thật để sinh CSP frame-src.
 *
 * Cố ý ĐẶT Ở ĐÂY chứ không ở lib/embed-source: `next.config.ts` được Next
 * transpile riêng và KHÔNG hiểu alias `@/`, nên file mà nó kéo vào phải không
 * import gì qua alias. Module này thuần dữ liệu, zero import — an toàn.
 */
export function embedHosts(): string[] {
  return EMBED_ALLOWLIST.filter((s) => s.verified).flatMap((s) => [...s.hosts]);
}
