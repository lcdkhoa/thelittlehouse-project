# External Embed Block Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: dùng `superpowers:executing-plans` để thi hành
> **inline** trong phiên. **KHÔNG dùng `subagent-driven-development`** — luật repo
> (`CLAUDE.md` §Conventions). Các bước dùng cú pháp checkbox (`- [ ]`) để theo dõi.

**Goal:** Cho phép giáo viên `premium`+ chèn khối nhúng nội dung ngoài (PhET, GeoGebra, Desmos,
Scratch, Padlet…) vào thân bài đọc, giới hạn bằng allowlist code-owned, hiển thị an toàn cho học sinh.

**Architecture:** Một allowlist thuần dữ liệu trong `src/configs/embed-allowlist.ts` là nguồn sự
thật duy nhất; một resolver thuần hàm (`src/lib/embed-source.ts`) dùng chung cho **cả ba** nơi —
editor, renderer học sinh, và validate server — nên không có đường nào lệch nhau. Node Tiptap
`externalEmbed` bám đúng tiền lệ `VideoNode`/`VideoEmbed` đã có. Gate tier chỉ ở client
(quyết định owner §9.6 của spec); allowlist thì thực thi vô điều kiện ở server và ở renderer.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, Tiptap 3, Zod, Vitest + RTL.

**Spec:** `docs/superpowers/specs/2026-08-04-external-embed-block-design.md` — đọc §6, §7, §9
trước khi bắt đầu.

## Global Constraints

- **Không bịa code.** Mọi khẳng định về hành vi phải dựa trên thứ đã đọc trong repo/`node_modules`.
- **Test bắt buộc**, ngưỡng ~70% coverage trên code mới (D-234). Bug fix ⇒ test đỏ trước.
- **Test đủ 4 vai** (D-213): `student` / `teacher` chủ khoá / **co-teacher ACCEPTED** / `admin`.
- **i18n cả `vi` và `en`** cho mọi chuỗi người dùng thấy — `src/i18n/messages/vi.ts` + `en.ts`.
- **Báo lỗi 3 tầng** (D-317→D-324): lỗi thuộc một ô ⇒ viền đỏ + helper text, **không** toast.
- **Dùng component chung**: `ModernDialog`, `ModernTextField`, `ModernAlert` — không tự dựng mới.
- **Không hardcode màu/size** — lấy từ `theme.palette.*` / `theme.typography.*`.
- **Không dark mode** — không thêm `theme.applyStyles("dark", …)`.
- **Prettier chỉ trên file đã sửa**: `npx prettier --write <file>` — **không** `npm run format`.
- **Git:** author `lcdkhoa <lcdkhoa@hotmail.com>`, **không** thêm trailer `Co-Authored-By:`.
- Chạy `npm run lint` và `npm run build` xanh trước khi kết thúc.

## File Structure

| File                                                  | Trách nhiệm                                              | Task |
| ----------------------------------------------------- | -------------------------------------------------------- | ---- |
| `src/configs/embed-allowlist.ts`                      | Dữ liệu thuần: danh sách nguồn được phép + cờ `verified` | 1    |
| `src/lib/embed-source.ts`                             | Resolver thuần hàm: URL → nguồn + URL nhúng, hoặc `null` | 1    |
| `src/configs/features.ts`                             | Thêm key `external_embed`                                | 2    |
| `prisma/seed-content/plans.ts`                        | Bật key cho `premium` + `ultra`                          | 2    |
| `src/i18n/messages/{vi,en}.ts`                        | Nhãn feature + chuỗi UI                                  | 2, 5 |
| `src/components/content/ExternalEmbed.tsx`            | Component chung (editor + player)                        | 3    |
| `src/components/BlockEditor/extensions/EmbedNode.tsx` | Node Tiptap atom                                         | 4    |
| `src/components/BlockEditor/extensions/index.ts`      | Khai node vào schema                                     | 4    |
| `src/components/BlockEditor/render/renderDoc.tsx`     | `case "externalEmbed"` cho học sinh                      | 4    |
| `src/components/Media/EmbedUrlDialog.tsx`             | Dialog dán URL                                           | 5    |
| `src/components/BlockEditor/Toolbar.tsx`              | Nút chèn + ổ khoá theo tier chủ khoá                     | 5    |
| `src/app/api/lessons/[id]/content/route.ts`           | Chặn URL ngoài allowlist khi lưu                         | 6    |
| `next.config.ts`                                      | CSP `frame-src` + `frame-ancestors`                      | 7    |

---

### Task 1: Allowlist + resolver

**Files:**

- Create: `src/configs/embed-allowlist.ts`
- Create: `src/lib/embed-source.ts`
- Test: `src/lib/embed-source.test.ts`

**Interfaces:**

- Produces:
  - `interface EmbedSource { id: string; label: string; hosts: readonly string[]; verified: boolean; aspectRatio: number; sandboxExtra?: readonly string[]; toEmbedUrl?: (u: URL) => string | null; note: string }`
  - `EMBED_ALLOWLIST: readonly EmbedSource[]`
  - `embedHosts(): string[]` — mọi host của entry `verified: true`, dùng để sinh CSP ở Task 7.
  - `resolveEmbedSource(raw: string): { source: EmbedSource; embedUrl: string } | null`
- Consumes: —

- [ ] **Step 1: Viết test đỏ**

Tạo `src/lib/embed-source.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { embedHosts, resolveEmbedSource } from "./embed-source";

describe("resolveEmbedSource", () => {
  it("nhận URL PhET thật và giữ nguyên URL", () => {
    const url =
      "https://phet.colorado.edu/sims/html/wave-interference/latest/wave-interference_en.html";
    const r = resolveEmbedSource(url);
    expect(r?.source.id).toBe("phet");
    expect(r?.embedUrl).toBe(url);
  });

  it("chuẩn hoá URL project Scratch sang đường nhúng", () => {
    const r = resolveEmbedSource("https://scratch.mit.edu/projects/10128407");
    expect(r?.embedUrl).toBe("https://scratch.mit.edu/projects/10128407/embed");
  });

  it("giữ nguyên URL Scratch đã ở dạng /embed", () => {
    const r = resolveEmbedSource("https://scratch.mit.edu/projects/10128407/embed");
    expect(r?.embedUrl).toBe("https://scratch.mit.edu/projects/10128407/embed");
  });

  it("thêm ?embed cho Desmos", () => {
    const r = resolveEmbedSource("https://www.desmos.com/calculator/abc123");
    expect(r?.embedUrl).toBe("https://www.desmos.com/calculator/abc123?embed=");
  });

  it("từ chối http (mixed content)", () => {
    expect(resolveEmbedSource("http://phet.colorado.edu/sims/x.html")).toBeNull();
  });

  it("từ chối javascript: và data:", () => {
    expect(resolveEmbedSource("javascript:alert(1)")).toBeNull();
    expect(resolveEmbedSource("data:text/html,<h1>x</h1>")).toBeNull();
  });

  it("từ chối domain ngoài allowlist", () => {
    expect(resolveEmbedSource("https://evil.example.com/x")).toBeNull();
  });

  it("từ chối domain lừa hậu tố (phet.colorado.edu.evil.com)", () => {
    expect(resolveEmbedSource("https://phet.colorado.edu.evil.com/x")).toBeNull();
  });

  it("chấp nhận subdomain hợp lệ", () => {
    expect(resolveEmbedSource("https://www.geogebra.org/classic")?.source.id).toBe("geogebra");
  });

  it("từ chối nguồn chưa xác minh (verified: false)", () => {
    expect(resolveEmbedSource("https://azota.vn/de-thi/abc")).toBeNull();
  });

  it("chuỗi rác không làm nổ hàm", () => {
    expect(resolveEmbedSource("")).toBeNull();
    expect(resolveEmbedSource("khong-phai-url")).toBeNull();
  });
});

describe("embedHosts", () => {
  it("chỉ trả host của nguồn đã xác minh", () => {
    const hosts = embedHosts();
    expect(hosts).toContain("phet.colorado.edu");
    expect(hosts).not.toContain("azota.vn");
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/lib/embed-source.test.ts`
Expected: FAIL — `Failed to resolve import "./embed-source"`.

- [ ] **Step 3: Viết `src/configs/embed-allowlist.ts`**

```ts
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

/** Token sandbox mặc định. KHÔNG có allow-top-navigation / allow-popups / allow-downloads / allow-modals (spec §3.1). */
export const EMBED_SANDBOX_BASE = ["allow-scripts", "allow-same-origin"] as const;
```

- [ ] **Step 4: Viết `src/lib/embed-source.ts`**

```ts
import { EMBED_ALLOWLIST, type EmbedSource } from "@/configs/embed-allowlist";

/** Host khớp chính xác hoặc là subdomain thật sự (chặn phet.colorado.edu.evil.com). */
function hostMatches(hostname: string, allowed: string): boolean {
  return hostname === allowed || hostname.endsWith(`.${allowed}`);
}

/**
 * URL người dùng dán → nguồn trong allowlist + URL nhúng đã chuẩn hoá.
 * null nếu: URL hỏng, không phải https, domain ngoài allowlist, hoặc nguồn chưa
 * `verified`. Dùng CHUNG cho editor, renderer học sinh và validate server —
 * đừng viết bản sao thứ hai (spec §6).
 */
export function resolveEmbedSource(raw: string): { source: EmbedSource; embedUrl: string } | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;

  const source = EMBED_ALLOWLIST.find(
    (s) => s.verified && s.hosts.some((h) => hostMatches(u.hostname, h)),
  );
  if (!source) return null;

  const embedUrl = source.toEmbedUrl ? source.toEmbedUrl(u) : u.toString();
  if (!embedUrl) return null;
  return { source, embedUrl };
}

/** Mọi host của nguồn đã xác minh — nguồn sự thật để sinh CSP frame-src (Task 7). */
export function embedHosts(): string[] {
  return EMBED_ALLOWLIST.filter((s) => s.verified).flatMap((s) => [...s.hosts]);
}
```

- [ ] **Step 5: Chạy test — phải XANH**

Run: `npx vitest run src/lib/embed-source.test.ts`
Expected: PASS, 12 test.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/configs/embed-allowlist.ts src/lib/embed-source.ts src/lib/embed-source.test.ts
git add src/configs/embed-allowlist.ts src/lib/embed-source.ts src/lib/embed-source.test.ts
git commit -m "feat(embed): allowlist nguồn nhúng + resolver dùng chung"
```

---

### Task 2: Feature key `external_embed`

**Files:**

- Modify: `src/configs/features.ts` (thêm entry vào `FEATURE_REGISTRY`, sau `quiz_media` dòng 119-124)
- Modify: `prisma/seed-content/plans.ts` (mảng feature ~dòng 237-256; block `premium` ~375-404; block `ultra` ~405-434)
- Modify: `src/i18n/messages/vi.ts` (~dòng 3086), `src/i18n/messages/en.ts` (~dòng 3093)
- Test: `src/configs/features.test.ts` (đã tồn tại — thêm case)

**Interfaces:**

- Produces: `FEATURES.EXTERNAL_EMBED === "external_embed"` (sinh tự động bởi `FEATURES`,
  `features.ts:342-344`); type `FeatureKey` tự nới rộng.
- Consumes: —

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/configs/features.test.ts`:

```ts
it("external_embed là boolean, fail-closed false, nhóm Authoring", () => {
  const def = FEATURE_REGISTRY.external_embed;
  expect(def.type).toBe("boolean");
  expect(def.default).toBe(false);
  expect(def.category).toBe(FeatureCategory.Authoring);
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/configs/features.test.ts`
Expected: FAIL — `Property 'external_embed' does not exist`.

- [ ] **Step 3: Thêm vào registry**

Trong `src/configs/features.ts`, ngay sau block `quiz_media` (kết thúc dòng 124):

```ts
  // Whether a teacher may embed allowlisted third-party interactive content
  // (PhET/GeoGebra/Desmos/…) into a reading lesson body. Gated on the course
  // OWNER's tier, and — by owner decision — enforced CLIENT-SIDE ONLY; the
  // server only enforces the allowlist. See the 2026-08-04 embed spec §6.2/§9.6.
  external_embed: {
    key: "external_embed",
    type: "boolean",
    default: false,
    category: FeatureCategory.Authoring,
  },
```

- [ ] **Step 4: Thêm vào seed**

Trong `prisma/seed-content/plans.ts`, thêm vào mảng định nghĩa feature (cùng dạng entry
`quiz_media` dòng 237-246; đặt `order` là số kế tiếp lớn nhất đang có — kiểm bằng
`grep -n "order:" prisma/seed-content/plans.ts | tail -5`):

```ts
  {
    key: "external_embed",
    name: "Nhúng nội dung tương tác từ nguồn ngoài (PhET, GeoGebra…)",
    category: "Soạn thảo",
    icon: "IntegrationInstructionsOutlined",
    order: <số kế tiếp>,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
```

Rồi thêm `external_embed: { enabled: true },` vào **cả** block `premium` (cạnh
`quiz_media` dòng 389) **và** block `ultra` (cạnh dòng 426). **Không** thêm vào `free`.

- [ ] **Step 5: Thêm i18n (cả hai file)**

`src/i18n/messages/vi.ts`, cạnh `quiz_media` (dòng 3086):

```ts
      external_embed: "Nhúng nội dung tương tác từ nguồn ngoài",
```

`src/i18n/messages/en.ts`, cạnh `quiz_media` (dòng 3093):

```ts
      external_embed: "Embed interactive content from allowed sources",
```

- [ ] **Step 6: Chạy test — phải XANH**

Run: `npx vitest run src/configs/features.test.ts src/i18n`
Expected: PASS. (Repo có test đối chiếu registry ↔ i18n; nếu nó đỏ vì thiếu key ở một
ngôn ngữ thì bổ sung nốt — đó chính là D-200.)

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/configs/features.ts prisma/seed-content/plans.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts src/configs/features.test.ts
git add src/configs/features.ts prisma/seed-content/plans.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts src/configs/features.test.ts
git commit -m "feat(embed): feature key external_embed cho premium+"
```

---

### Task 3: Component `ExternalEmbed`

**Files:**

- Create: `src/components/content/ExternalEmbed.tsx`
- Test: `src/components/content/ExternalEmbed.test.tsx`
- Modify: `src/i18n/messages/{vi,en}.ts` — thêm nhóm `editor.embed.*`

**Interfaces:**

- Consumes: `resolveEmbedSource` (Task 1), `EMBED_SANDBOX_BASE` (Task 1)
- Produces: `export default function ExternalEmbed({ url, title, caption }: { url: string; title?: string; caption?: string })`

- [ ] **Step 1: Viết test đỏ**

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import ExternalEmbed from "./ExternalEmbed";

const PHET =
  "https://phet.colorado.edu/sims/html/wave-interference/latest/wave-interference_en.html";

describe("ExternalEmbed", () => {
  it("chưa bấm thì KHÔNG gắn iframe (click-to-load)", () => {
    render(<ExternalEmbed url={PHET} title="Sóng" />);
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("luôn hiện nhãn nguồn để chống phishing", () => {
    render(<ExternalEmbed url={PHET} />);
    expect(screen.getByText(/phet\.colorado\.edu/)).toBeInTheDocument();
  });

  it("bấm nút tải thì gắn iframe với sandbox không cho top-navigation", async () => {
    render(<ExternalEmbed url={PHET} title="Sóng" />);
    await userEvent.click(screen.getByRole("button", { name: /tải|load/i }));
    const frame = document.querySelector("iframe");
    expect(frame).not.toBeNull();
    expect(frame?.getAttribute("src")).toBe(PHET);
    const sandbox = frame?.getAttribute("sandbox") ?? "";
    expect(sandbox).toContain("allow-scripts");
    expect(sandbox).not.toContain("allow-top-navigation");
    expect(sandbox).not.toContain("allow-popups");
    expect(frame?.getAttribute("referrerpolicy")).toBe("no-referrer");
  });

  it("URL ngoài allowlist hạ xuống thẻ link, KHÔNG bao giờ ra iframe", async () => {
    render(<ExternalEmbed url="https://evil.example.com/x" />);
    expect(document.querySelector("iframe")).toBeNull();
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "https://evil.example.com/x");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("nguồn chưa verified cũng hạ xuống thẻ link", () => {
    render(<ExternalEmbed url="https://azota.vn/de-thi/abc" />);
    expect(document.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("link")).toBeInTheDocument();
  });

  it("luôn có đường thoát mở tab mới kể cả khi nhúng được", () => {
    render(<ExternalEmbed url={PHET} />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/components/content/ExternalEmbed.test.tsx`
Expected: FAIL — không import được `./ExternalEmbed`.

- [ ] **Step 3: Thêm i18n `editor.embed.*` (vi + en)**

`vi.ts` — trong nhóm `editor`:

```ts
      embed: {
        sourceLabel: "Nội dung từ {host}",
        load: "Tải nội dung",
        openNewTab: "Mở trong tab mới",
        fullscreen: "Toàn màn hình",
        blocked: "Nguồn này chưa được hỗ trợ nhúng.",
        tapToInteract: "Chạm để tương tác",
      },
```

`en.ts` — cùng vị trí:

```ts
      embed: {
        sourceLabel: "Content from {host}",
        load: "Load content",
        openNewTab: "Open in new tab",
        fullscreen: "Fullscreen",
        blocked: "This source is not supported for embedding yet.",
        tapToInteract: "Tap to interact",
      },
```

- [ ] **Step 4: Viết component**

```tsx
"use client";

import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import { Box, Button, Chip, Link as MuiLink, Stack, Typography } from "@mui/material";
import { useState } from "react";
import { EMBED_SANDBOX_BASE } from "@/configs/embed-allowlist";
import { useTranslation } from "@/contexts/LocaleContext";
import { resolveEmbedSource } from "@/lib/embed-source";

/**
 * Khối nhúng nội dung ngoài — dùng CHUNG cho NodeView của editor và renderer
 * của học sinh (renderDoc), giống cặp VideoNode/VideoEmbed.
 *
 * Fail-closed: allowlist được kiểm tại thời điểm RENDER, không tin attrs đã lưu.
 * Nguồn bị gỡ khỏi allowlist ⇒ mọi bài giảng đang dùng tự hạ xuống thẻ link,
 * không cần migration (spec §6.3).
 */
export default function ExternalEmbed({
  url,
  title,
  caption,
}: {
  url: string;
  title?: string;
  caption?: string;
}) {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState(false);
  const resolved = resolveEmbedSource(url);

  const externalLink = (
    <MuiLink href={url} target="_blank" rel="noopener noreferrer nofollow" variant="caption">
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
        <OpenInNewIcon sx={{ fontSize: 14 }} />
        {t("editor.embed.openNewTab")}
      </Stack>
    </MuiLink>
  );

  if (!resolved) {
    return (
      <Box
        component="figure"
        sx={{ my: 4, mx: 0, p: 2, border: "1px solid", borderColor: "divider", borderRadius: 3 }}
      >
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {title || url}
        </Typography>
        <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 0.5 }}>
          {t("editor.embed.blocked")}
        </Typography>
        <Box sx={{ mt: 1 }}>{externalLink}</Box>
      </Box>
    );
  }

  const { source, embedUrl } = resolved;
  const host = new URL(embedUrl).hostname;
  const sandbox = [...EMBED_SANDBOX_BASE, ...(source.sandboxExtra ?? [])].join(" ");

  return (
    <Box component="figure" sx={{ my: 4, mx: 0, width: "100%" }}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1.5, flexWrap: "wrap" }}>
        <Chip size="small" variant="outlined" color="primary" label={source.label} />
        {/* Nhãn nguồn LUÔN hiển thị: minh bạch + chống phishing (spec §3.1). */}
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {t("editor.embed.sourceLabel").replace("{host}", host)}
        </Typography>
        <Box sx={{ ml: "auto" }}>{externalLink}</Box>
      </Stack>
      <Box
        sx={{
          position: "relative",
          width: "100%",
          paddingBottom: `${100 / source.aspectRatio}%`,
          borderRadius: 3,
          overflow: "hidden",
          border: "1px solid",
          borderColor: "divider",
          bgcolor: "action.hover",
        }}
      >
        {loaded ? (
          <Box
            component="iframe"
            src={embedUrl}
            title={title || source.label}
            sandbox={sandbox}
            referrerPolicy="no-referrer"
            allowFullScreen
            loading="lazy"
            sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: "none" }}
          />
        ) : (
          <Stack
            sx={{
              position: "absolute",
              inset: 0,
              alignItems: "center",
              justifyContent: "center",
              gap: 1.5,
              p: 2,
            }}
          >
            <Typography variant="body2" sx={{ fontWeight: 600, textAlign: "center" }}>
              {title || source.label}
            </Typography>
            {/* Click-to-load: một sim PhET nặng 5–20MB, không tự tải (spec §7). */}
            <Button variant="contained" size="small" onClick={() => setLoaded(true)}>
              {t("editor.embed.load")}
            </Button>
          </Stack>
        )}
      </Box>
      {caption ? (
        <Box component="figcaption" sx={{ mt: 2, textAlign: "center" }}>
          <Typography variant="caption" sx={{ fontStyle: "italic", color: "text.secondary" }}>
            {caption}
          </Typography>
        </Box>
      ) : null}
    </Box>
  );
}
```

- [ ] **Step 5: Chạy test — phải XANH**

Run: `npx vitest run src/components/content/ExternalEmbed.test.tsx`
Expected: PASS, 6 test.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/components/content/ExternalEmbed.tsx src/components/content/ExternalEmbed.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/components/content/ExternalEmbed.tsx src/components/content/ExternalEmbed.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(embed): component ExternalEmbed click-to-load + fail-closed"
```

---

### Task 4: Node Tiptap + renderer học sinh

> **Đây là task dễ hỏng nhất.** Quên `renderDoc` ⇒ giáo viên preview thấy đủ, **học sinh thấy
> trống** (`renderDoc.tsx:298-299` trả `<span>` rỗng cho atom node lạ). Test ở Step 1 so **hai
> đường** tới cùng kết quả — chuẩn D-213.

**Files:**

- Create: `src/components/BlockEditor/extensions/EmbedNode.tsx`
- Modify: `src/components/BlockEditor/extensions/index.ts` (import + thêm vào mảng cạnh `VideoNode` dòng 42)
- Modify: `src/components/BlockEditor/render/renderDoc.tsx` (import + `case "externalEmbed"` cạnh `case "videoEmbed"` dòng 259)
- Test: `src/components/BlockEditor/extensions/EmbedNode.test.tsx`

**Interfaces:**

- Consumes: `ExternalEmbed` (Task 3)
- Produces: node type `"externalEmbed"`, attrs `{ url: string; title: string; caption: string }`

- [ ] **Step 1: Viết test đỏ**

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import renderDoc from "../render/renderDoc";

const PHET =
  "https://phet.colorado.edu/sims/html/wave-interference/latest/wave-interference_en.html";

const doc = {
  type: "doc",
  content: [{ type: "externalEmbed", attrs: { url: PHET, title: "Sóng", caption: "Mô phỏng" } }],
};

describe("renderDoc — externalEmbed", () => {
  it("HỌC SINH thấy khối nhúng, không phải khoảng trắng", () => {
    render(<>{renderDoc(doc)}</>);
    expect(screen.getByText(/phet\.colorado\.edu/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /tải|load/i })).toBeInTheDocument();
  });

  it("giữ caption", () => {
    render(<>{renderDoc(doc)}</>);
    expect(screen.getByText("Mô phỏng")).toBeInTheDocument();
  });

  it("URL ngoài allowlist ra thẻ link, không iframe", () => {
    render(
      <>
        {renderDoc({
          type: "doc",
          content: [{ type: "externalEmbed", attrs: { url: "https://evil.example.com/x" } }],
        })}
      </>,
    );
    expect(document.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("link")).toBeInTheDocument();
  });
});
```

> Kiểm chữ ký thật của `renderDoc` trước khi chạy: `grep -n "export" src/components/BlockEditor/render/renderDoc.tsx`.
> Nếu nó không phải default export nhận `doc`, sửa import/gọi cho khớp — **đừng đổi `renderDoc` cho vừa test**.

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/components/BlockEditor/extensions/EmbedNode.test.tsx`
Expected: FAIL — không tìm thấy text `phet.colorado.edu` (node rơi vào nhánh `default`).

- [ ] **Step 3: Viết `EmbedNode.tsx`**

```tsx
"use client";

import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import ExternalEmbed from "@/components/content/ExternalEmbed";

function EmbedView({ node, selected }: NodeViewProps) {
  const { url, title, caption } = node.attrs as { url: string; title?: string; caption?: string };
  return (
    <NodeViewWrapper>
      <div
        contentEditable={false}
        style={{
          outline: selected ? "2px solid var(--mui-palette-primary-600)" : "none",
          borderRadius: 12,
        }}
      >
        {url ? <ExternalEmbed url={url} title={title} caption={caption} /> : null}
      </div>
    </NodeViewWrapper>
  );
}

/** Khối nhúng nội dung ngoài (atom). Chèn qua insertContent từ Toolbar. */
export const EmbedNode = Node.create({
  name: "externalEmbed",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      url: { default: "" },
      title: { default: "" },
      caption: { default: "" },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-embed]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-embed": HTMLAttributes.url ?? "" })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(EmbedView);
  },
});
```

- [ ] **Step 4: Khai vào schema editor**

`src/components/BlockEditor/extensions/index.ts` — thêm import cạnh dòng 12-14:

```ts
import { EmbedNode } from "./EmbedNode";
```

và thêm `EmbedNode,` vào mảng trả về, ngay sau `VideoNode,` (dòng 42).

- [ ] **Step 5: Khai vào renderer học sinh** ← **bước dễ quên nhất**

`src/components/BlockEditor/render/renderDoc.tsx` — thêm import cạnh dòng 6:

```ts
import ExternalEmbed from "@/components/content/ExternalEmbed";
```

và thêm case ngay sau `case "videoEmbed"` (kết thúc dòng 267):

```tsx
    case "externalEmbed":
      return (
        <ExternalEmbed
          key={key}
          url={str(node.attrs?.url)}
          title={str(node.attrs?.title)}
          caption={str(node.attrs?.caption)}
        />
      );
```

> `renderDoc.tsx` không có `"use client"` (render trên server), còn `ExternalEmbed` có —
> đúng mô hình đang chạy của `VideoEmbed` (`renderDoc.tsx:6`), không cần đổi gì.

- [ ] **Step 6: Chạy test — phải XANH**

Run: `npx vitest run src/components/BlockEditor/extensions/EmbedNode.test.tsx src/components/BlockEditor/render/renderDoc.test.tsx`
Expected: PASS (cả test cũ của `renderDoc` vẫn xanh).

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/components/BlockEditor/extensions/EmbedNode.tsx src/components/BlockEditor/extensions/index.ts src/components/BlockEditor/render/renderDoc.tsx src/components/BlockEditor/extensions/EmbedNode.test.tsx
git add src/components/BlockEditor/extensions/EmbedNode.tsx src/components/BlockEditor/extensions/index.ts src/components/BlockEditor/render/renderDoc.tsx src/components/BlockEditor/extensions/EmbedNode.test.tsx
git commit -m "feat(embed): node externalEmbed + renderer cho học sinh"
```

---

### Task 5: Dialog chèn + nút toolbar có gate tier

**Files:**

- Create: `src/components/Media/EmbedUrlDialog.tsx`
- Modify: `src/components/BlockEditor/Toolbar.tsx` (state `media` dòng 39; nút cạnh dòng 271-276; dialog cạnh dòng 294-305)
- Modify: `src/i18n/messages/{vi,en}.ts` — thêm `editor.embed.dialogTitle` / `urlLabel` / `insert` / `locked` / `titleLabel` / `captionLabel`
- Test: `src/components/Media/EmbedUrlDialog.test.tsx`, `src/components/BlockEditor/Toolbar.embed.test.tsx`

**Interfaces:**

- Consumes: `resolveEmbedSource` (Task 1), `FEATURES.EXTERNAL_EMBED` (Task 2), `useOwnerFeature`
  (`src/contexts/OwnerEntitlementContext.tsx:56` — **fail-closed `false` khi không có provider**)
- Produces: `EmbedUrlDialog` với `onSelect: (v: { url: string; title: string; caption: string }) => void`

- [ ] **Step 1: Viết test đỏ cho dialog**

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import EmbedUrlDialog from "./EmbedUrlDialog";

const PHET =
  "https://phet.colorado.edu/sims/html/wave-interference/latest/wave-interference_en.html";

describe("EmbedUrlDialog", () => {
  it("nhận URL hợp lệ và trả URL đã chuẩn hoá", async () => {
    const onSelect = vi.fn();
    render(<EmbedUrlDialog open onClose={() => {}} onSelect={onSelect} />);
    await userEvent.type(screen.getByLabelText(/URL/i), PHET);
    await userEvent.click(screen.getByRole("button", { name: /chèn|insert/i }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ url: PHET }));
  });

  it("URL ngoài allowlist: lỗi ở TẦNG FIELD, không gọi onSelect", async () => {
    const onSelect = vi.fn();
    render(<EmbedUrlDialog open onClose={() => {}} onSelect={onSelect} />);
    await userEvent.type(screen.getByLabelText(/URL/i), "https://evil.example.com/x");
    await userEvent.click(screen.getByRole("button", { name: /chèn|insert/i }));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/URL/i)).toHaveAccessibleDescription(
      /chưa được hỗ trợ|not supported/i,
    );
  });

  it("nút chèn KHÔNG bị disable (chuẩn báo lỗi 3 tầng)", () => {
    render(<EmbedUrlDialog open onClose={() => {}} onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: /chèn|insert/i })).toBeEnabled();
  });

  it("URL Scratch được chuẩn hoá sang /embed", async () => {
    const onSelect = vi.fn();
    render(<EmbedUrlDialog open onClose={() => {}} onSelect={onSelect} />);
    await userEvent.type(
      screen.getByLabelText(/URL/i),
      "https://scratch.mit.edu/projects/10128407",
    );
    await userEvent.click(screen.getByRole("button", { name: /chèn|insert/i }));
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ url: "https://scratch.mit.edu/projects/10128407/embed" }),
    );
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/components/Media/EmbedUrlDialog.test.tsx`
Expected: FAIL — không import được.

- [ ] **Step 3: Thêm i18n (vi + en)**

Bổ sung vào nhóm `editor.embed` đã tạo ở Task 3 — `vi.ts`:

```ts
        dialogTitle: "Chèn nội dung tương tác",
        urlLabel: "URL nội dung",
        titleLabel: "Tiêu đề (tuỳ chọn)",
        captionLabel: "Chú thích (tuỳ chọn)",
        insert: "Chèn",
        locked: "Nâng cấp lên Premium để nhúng nội dung tương tác",
        allowedHint: "Nguồn được hỗ trợ: {list}",
```

`en.ts`:

```ts
        dialogTitle: "Insert interactive content",
        urlLabel: "Content URL",
        titleLabel: "Title (optional)",
        captionLabel: "Caption (optional)",
        insert: "Insert",
        locked: "Upgrade to Premium to embed interactive content",
        allowedHint: "Supported sources: {list}",
```

- [ ] **Step 4: Viết `EmbedUrlDialog.tsx`**

```tsx
"use client";

import IntegrationInstructionsOutlinedIcon from "@mui/icons-material/IntegrationInstructionsOutlined";
import { Button, Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { EMBED_ALLOWLIST } from "@/configs/embed-allowlist";
import { useTranslation } from "@/contexts/LocaleContext";
import { resolveEmbedSource } from "@/lib/embed-source";

/**
 * Dán URL nội dung ngoài. Lỗi "ngoài allowlist" là lỗi của ĐÚNG MỘT Ô nên báo ở
 * TẦNG FIELD (viền đỏ + helper text), không toast — chuẩn báo lỗi 3 tầng
 * (D-317→D-324). Nút chèn KHÔNG disable: disable sẽ giấu mất ô nào sai.
 */
export default function EmbedUrlDialog({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (v: { url: string; title: string; caption: string }) => void;
}) {
  const { t } = useTranslation();
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setUrl("");
      setTitle("");
      setCaption("");
      setUrlError(null);
    }
  }, [open]);

  const allowedList = EMBED_ALLOWLIST.filter((s) => s.verified)
    .map((s) => s.label)
    .join(", ");

  const submit = () => {
    const resolved = resolveEmbedSource(url.trim());
    if (!resolved) {
      setUrlError(t("editor.embed.blocked"));
      return;
    }
    onSelect({ url: resolved.embedUrl, title: title.trim(), caption: caption.trim() });
    onClose();
  };

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      title={t("editor.embed.dialogTitle")}
      icon={<IntegrationInstructionsOutlinedIcon />}
      footer={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button variant="contained" onClick={submit}>
            {t("editor.embed.insert")}
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        <ModernTextField
          id="embed-url"
          label={t("editor.embed.urlLabel")}
          placeholder="https://phet.colorado.edu/sims/html/…"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            // Re-validate khi gõ, nhưng chỉ với ô đã đỏ (D-317→D-324).
            if (urlError) setUrlError(null);
          }}
          error={Boolean(urlError)}
          helperText={urlError ?? undefined}
          required
          fullWidth
          autoFocus
        />
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {t("editor.embed.allowedHint").replace("{list}", allowedList)}
        </Typography>
        <ModernTextField
          id="embed-title"
          label={t("editor.embed.titleLabel")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          fullWidth
        />
        <ModernTextField
          id="embed-caption"
          label={t("editor.embed.captionLabel")}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          fullWidth
          kind="textarea"
          minRows={2}
        />
      </Stack>
    </ModernDialog>
  );
}
```

> `ModernTextField` bắt buộc nhận `id` — thiếu `id` thì MUI không nối `aria-describedby`
> (`TextField.js:137`) và screen reader không đọc được lỗi (D-317→D-324).

- [ ] **Step 5: Chạy test dialog — XANH**

Run: `npx vitest run src/components/Media/EmbedUrlDialog.test.tsx`
Expected: PASS, 4 test.

- [ ] **Step 6: Viết test đỏ cho gate ở Toolbar (đủ 4 vai)**

`src/components/BlockEditor/Toolbar.embed.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { OwnerEntitlementProvider } from "@/contexts/OwnerEntitlementContext";
import Toolbar from "./Toolbar";

// Editor giả tối thiểu: Toolbar chỉ cần on/off + chain() cho các nút khác.
function fakeEditor() {
  const chain: Record<string, unknown> = {};
  const proxy: unknown = new Proxy(chain, {
    get: () => () => proxy,
  });
  return {
    on: vi.fn(),
    off: vi.fn(),
    chain: () => proxy,
    isActive: () => false,
    can: () => ({ chain: () => proxy }),
  } as never;
}

function renderToolbar(externalEmbed: boolean) {
  const snapshot = { values: { external_embed: externalEmbed } } as never;
  return render(
    <OwnerEntitlementProvider snapshot={snapshot}>
      <Toolbar editor={fakeEditor()} />
    </OwnerEntitlementProvider>,
  );
}

describe("Toolbar — nút nhúng nội dung ngoài", () => {
  it("chủ khoá PREMIUM: nút mở, bấm ra dialog", async () => {
    renderToolbar(true);
    await userEvent.click(screen.getByRole("button", { name: /nhúng|embed/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("chủ khoá FREE: nút hiện ổ khoá và KHÔNG mở dialog", async () => {
    renderToolbar(false);
    const btn = screen.getByRole("button", { name: /premium|nâng cấp|upgrade/i });
    // KHÔNG disable — disable giấu mất lý do (D-317→D-324).
    expect(btn).toBeEnabled();
    await userEvent.click(btn);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("CO-TEACHER free trong khoá của chủ premium: nút MỞ (gate theo tier chủ khoá — D-219)", async () => {
    // Provider được dựng server-side từ tier CHỦ KHOÁ, nên co-teacher free vẫn thấy true.
    renderToolbar(true);
    expect(screen.getByRole("button", { name: /nhúng|embed/i })).toBeEnabled();
  });

  it("không có provider ⇒ fail-closed (khoá)", async () => {
    render(<Toolbar editor={fakeEditor()} />);
    expect(screen.queryByRole("button", { name: /^nhúng|^embed/i })).toBeNull();
  });
});
```

- [ ] **Step 7: Chạy để thấy ĐỎ**

Run: `npx vitest run src/components/BlockEditor/Toolbar.embed.test.tsx`
Expected: FAIL — không có nút nào khớp `/nhúng|embed/i`.

- [ ] **Step 8: Sửa `Toolbar.tsx`**

Thêm import:

```ts
import IntegrationInstructionsOutlinedIcon from "@mui/icons-material/IntegrationInstructionsOutlined";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import EmbedUrlDialog from "@/components/Media/EmbedUrlDialog";
import { FEATURES } from "@/configs/features";
import { useOwnerFeature } from "@/contexts/OwnerEntitlementContext";
```

Đổi state (dòng 39):

```ts
const [media, setMedia] = useState<null | "image" | "video" | "embed">(null);
```

Thêm ngay sau `const { t } = useTranslation();` (dòng 37):

```ts
// Gate THƯƠNG MẠI, resolve trên tier CHỦ KHOÁ (D-219) — không phải actor.
// Server KHÔNG kiểm key này (quyết định owner, spec §6.2/§9.6); server chỉ
// kiểm allowlist. Fail-closed false khi không có provider.
const canEmbed = useOwnerFeature(FEATURES.EXTERNAL_EMBED);
const router = useRouter();
```

(thêm `import { useRouter } from "next/navigation";`)

Thêm nút sau nút `horizontalRule` (sau dòng 276):

```tsx
<Btn
  title={canEmbed ? t("editor.embed.dialogTitle") : t("editor.embed.locked")}
  onClick={() => (canEmbed ? setMedia("embed") : router.push("/upgrade"))}
>
  {canEmbed ? (
    <IntegrationInstructionsOutlinedIcon fontSize="small" />
  ) : (
    <LockOutlinedIcon fontSize="small" />
  )}
</Btn>
```

Thêm dialog sau `VideoUrlDialog` (sau dòng 305):

```tsx
<EmbedUrlDialog
  open={media === "embed"}
  onClose={() => setMedia(null)}
  onSelect={(v) => {
    editor
      .chain()
      .focus()
      .insertContent({
        type: "externalEmbed",
        attrs: { url: v.url, title: v.title, caption: v.caption },
      })
      .run();
    setMedia(null);
  }}
/>
```

- [ ] **Step 9: Chạy test — XANH**

Run: `npx vitest run src/components/BlockEditor/Toolbar.embed.test.tsx src/components/BlockEditor/Toolbar.test.tsx`
Expected: PASS (test Toolbar cũ vẫn xanh).

- [ ] **Step 10: Commit**

```bash
npx prettier --write src/components/Media/EmbedUrlDialog.tsx src/components/Media/EmbedUrlDialog.test.tsx src/components/BlockEditor/Toolbar.tsx src/components/BlockEditor/Toolbar.embed.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/components/Media/EmbedUrlDialog.tsx src/components/Media/EmbedUrlDialog.test.tsx src/components/BlockEditor/Toolbar.tsx src/components/BlockEditor/Toolbar.embed.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(embed): dialog chèn + nút toolbar gate theo tier chủ khoá"
```

---

### Task 6: Chặn URL ngoài allowlist ở server

> Server **chỉ** kiểm allowlist (gate an toàn), **không** kiểm `external_embed` (gate thương mại) —
> quyết định owner §9.6. Test ở Step 1 khoá luôn hành vi đó để phiên sau không "sửa nhầm" thành 403.

**Files:**

- Create: `src/lib/embed-guard.ts`
- Modify: `src/app/api/lessons/[id]/content/route.ts` (sau `lessonContentSchema.parse`, dòng 46)
- Test: `src/lib/embed-guard.test.ts`

**Interfaces:**

- Consumes: `resolveEmbedSource` (Task 1)
- Produces: `collectBlockedEmbedUrls(doc: unknown): string[]` — mọi URL của node `externalEmbed`
  mà `resolveEmbedSource` trả `null`.

- [ ] **Step 1: Viết test đỏ**

```ts
import { describe, expect, it } from "vitest";
import { collectBlockedEmbedUrls } from "./embed-guard";

const PHET =
  "https://phet.colorado.edu/sims/html/wave-interference/latest/wave-interference_en.html";

describe("collectBlockedEmbedUrls", () => {
  it("cho qua URL trong allowlist", () => {
    const doc = { type: "doc", content: [{ type: "externalEmbed", attrs: { url: PHET } }] };
    expect(collectBlockedEmbedUrls(doc)).toEqual([]);
  });

  it("bắt URL ngoài allowlist", () => {
    const doc = {
      type: "doc",
      content: [{ type: "externalEmbed", attrs: { url: "https://evil.example.com/x" } }],
    };
    expect(collectBlockedEmbedUrls(doc)).toEqual(["https://evil.example.com/x"]);
  });

  it("bắt cả node lồng sâu", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "blockquote",
          content: [{ type: "externalEmbed", attrs: { url: "https://evil.example.com/y" } }],
        },
      ],
    };
    expect(collectBlockedEmbedUrls(doc)).toEqual(["https://evil.example.com/y"]);
  });

  it("bỏ qua node khác và doc rỗng/rác", () => {
    expect(collectBlockedEmbedUrls({ type: "doc", content: [{ type: "paragraph" }] })).toEqual([]);
    expect(collectBlockedEmbedUrls(null)).toEqual([]);
    expect(collectBlockedEmbedUrls("khong-phai-doc")).toEqual([]);
  });

  it("không lặp vô hạn với cấu trúc tự tham chiếu", () => {
    const node: Record<string, unknown> = { type: "doc" };
    node.content = [node];
    expect(() => collectBlockedEmbedUrls(node)).not.toThrow();
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/lib/embed-guard.test.ts`
Expected: FAIL — không import được `./embed-guard`.

- [ ] **Step 3: Viết `src/lib/embed-guard.ts`**

```ts
import { resolveEmbedSource } from "./embed-source";

interface MaybeNode {
  type?: unknown;
  attrs?: { url?: unknown };
  content?: unknown;
}

/**
 * Quét document ProseMirror, trả về mọi URL của node `externalEmbed` KHÔNG nằm
 * trong allowlist. Đây là gate AN TOÀN — áp dụng vô điều kiện, kể cả admin/ultra.
 * Gate THƯƠNG MẠI (external_embed) cố ý KHÔNG kiểm ở đây: spec §6.2/§9.6.
 */
export function collectBlockedEmbedUrls(doc: unknown): string[] {
  const blocked: string[] = [];
  const seen = new WeakSet<object>();

  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (seen.has(node as object)) return;
    seen.add(node as object);

    const n = node as MaybeNode;
    if (n.type === "externalEmbed") {
      const url = typeof n.attrs?.url === "string" ? n.attrs.url : "";
      if (url && !resolveEmbedSource(url)) blocked.push(url);
    }
    if (Array.isArray(n.content)) n.content.forEach(walk);
  };

  walk(doc);
  return blocked;
}
```

- [ ] **Step 4: Chạy test — XANH**

Run: `npx vitest run src/lib/embed-guard.test.ts`
Expected: PASS, 5 test.

- [ ] **Step 5: Nối vào route**

`src/app/api/lessons/[id]/content/route.ts` — thêm import:

```ts
import { collectBlockedEmbedUrls } from "@/lib/embed-guard";
```

và chèn giữa dòng 46 (`lessonContentSchema.parse`) và dòng 48 (`writeLessonContent`):

```ts
// Gate AN TOÀN: URL nhúng ngoài allowlist bị từ chối, kể cả owner ultra và
// admin. Gate THƯƠNG MẠI (external_embed) cố ý KHÔNG kiểm ở đây — chỉ ẩn
// nút ở client (spec 2026-08-04 §6.2/§9.6).
const blocked = collectBlockedEmbedUrls(content);
if (blocked.length > 0) {
  return jsonError(400, "errors.embedSourceNotAllowed", { field: "content", blocked });
}
```

> Kiểm chữ ký thật của `jsonError` trước khi viết:
> `grep -n "export function jsonError" -A 10 src/lib/api-helpers.ts`.
> Nếu nó không nhận tham số thứ ba, truyền chi tiết theo đúng cách file đó đã làm —
> **đừng đổi `jsonError` cho vừa plan**. Server trả **key i18n**, không trả câu tiếng Anh cứng
> (D-317→D-324: prose sẽ bị coi là message người dùng và đè mất fallback).

Thêm i18n `errors.embedSourceNotAllowed` vào **cả** `vi.ts` và `en.ts`:

```ts
      embedSourceNotAllowed: "Nội dung nhúng có nguồn không được hỗ trợ.",
```

```ts
      embedSourceNotAllowed: "The embedded content comes from an unsupported source.",
```

- [ ] **Step 6: Viết test route (đủ vai)**

Thêm vào `src/app/api/lessons/[id]/content/route.test.ts` (nếu chưa có file thì tạo, bám đúng
cách mock của các test route khác — `grep -rl "api/lessons" src/app/api --include=*.test.ts`):

```ts
it("chủ khoá FREE lưu được node embed hợp lệ ⇒ 200 (server KHÔNG gate tier — spec §9.6)", async () => {
  // ... dựng session teacher chủ khoá tier free theo đúng helper mock của file này
  const res = await PUT(
    reqWithDoc({ type: "doc", content: [{ type: "externalEmbed", attrs: { url: PHET } }] }),
    params,
  );
  expect(res.status).toBe(200);
});

it("URL ngoài allowlist ⇒ 400 kể cả với admin", async () => {
  const res = await PUT(
    reqWithDoc({
      type: "doc",
      content: [{ type: "externalEmbed", attrs: { url: "https://evil.example.com/x" } }],
    }),
    params,
  );
  expect(res.status).toBe(400);
});
```

- [ ] **Step 7: Chạy test — XANH**

Run: `npx vitest run src/app/api/lessons src/lib/embed-guard.test.ts`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
npx prettier --write src/lib/embed-guard.ts src/lib/embed-guard.test.ts "src/app/api/lessons/[id]/content/route.ts" src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/lib/embed-guard.ts src/lib/embed-guard.test.ts "src/app/api/lessons/[id]/content/route.ts" src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(embed): server chặn URL nhúng ngoài allowlist"
```

---

### Task 7: CSP — `frame-src` + `frame-ancestors`

> **Chỉ** hai chỉ thị này. **Không** khai `script-src`/`style-src`/`default-src` — Emotion inject
> inline `<style>` và Next inject inline script cần nonce; thêm vào là vỡ toàn app (spec §3.1).
> `next.config.ts` hiện **không có** `headers()` (đã đọc, 29 dòng) — đây là CSP đầu tiên của repo.

**Files:**

- Create: `src/lib/csp.ts`
- Modify: `next.config.ts`
- Test: `src/lib/csp.test.ts`

**Interfaces:**

- Consumes: `embedHosts()` (Task 1)
- Produces: `buildContentSecurityPolicy(): string`

- [ ] **Step 1: Viết test đỏ**

```ts
import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy } from "./csp";

describe("buildContentSecurityPolicy", () => {
  const csp = buildContentSecurityPolicy();

  it("cho phép host nhúng đã xác minh", () => {
    expect(csp).toContain("frame-src");
    expect(csp).toContain("phet.colorado.edu");
  });

  it("KHÔNG cho phép nguồn chưa xác minh", () => {
    expect(csp).not.toContain("azota.vn");
  });

  it("chặn nhúng ngược app", () => {
    expect(csp).toContain("frame-ancestors 'self'");
  });

  it("KHÔNG khai script-src/style-src (sẽ vỡ Emotion + Next inline)", () => {
    expect(csp).not.toContain("script-src");
    expect(csp).not.toContain("style-src");
    expect(csp).not.toContain("default-src");
  });

  it("giữ được YouTube/Vimeo — khối video sẵn có cũng là iframe", () => {
    expect(csp).toContain("www.youtube-nocookie.com");
    expect(csp).toContain("player.vimeo.com");
  });
});
```

> Case cuối là **hồi quy thật**: `VideoEmbed.tsx:26,31` nhúng YouTube/Vimeo bằng iframe. Thiếu
> chúng trong `frame-src` thì CSP mới sẽ **giết khối video đang chạy trong production**.

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/lib/csp.test.ts`
Expected: FAIL — không import được `./csp`.

- [ ] **Step 3: Viết `src/lib/csp.ts`**

```ts
import { embedHosts } from "./embed-source";

/**
 * CSP tối thiểu của app. CỐ Ý chỉ có frame-src + frame-ancestors:
 *  - frame-src: lớp thực thi THẬT cho allowlist nhúng (sandbox chỉ là lớp 2).
 *  - frame-ancestors 'self': chặn người khác nhúng ngược app (clickjacking).
 * KHÔNG thêm script-src/style-src/default-src — Emotion và Next inject inline,
 * sẽ vỡ toàn app (spec 2026-08-04 §3.1).
 */
export function buildContentSecurityPolicy(): string {
  const frameSrc = [
    "'self'",
    // Khối video sẵn có (VideoEmbed.tsx:26,31) — thiếu là chết tính năng đang chạy.
    "https://www.youtube-nocookie.com",
    "https://player.vimeo.com",
    ...embedHosts().map((h) => `https://${h}`),
    // Nguồn nhúng phục vụ nội dung qua subdomain (vd. www.geogebra.org).
    ...embedHosts().map((h) => `https://*.${h}`),
  ].join(" ");

  return [`frame-src ${frameSrc}`, "frame-ancestors 'self'"].join("; ");
}
```

- [ ] **Step 4: Nối vào `next.config.ts`**

Thêm import và khối `headers` vào `nextConfig` (cạnh `devIndicators: false`, dòng 26):

```ts
import { buildContentSecurityPolicy } from "./src/lib/csp";
```

```ts
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "Content-Security-Policy", value: buildContentSecurityPolicy() }],
      },
    ];
  },
```

- [ ] **Step 5: Chạy test + build**

Run: `npx vitest run src/lib/csp.test.ts && npm run build`
Expected: test PASS; build xanh. Nếu build không import được `./src/lib/csp` từ `next.config.ts`,
inline chuỗi CSP bằng cách import từ đường dẫn tương đối đúng — **đừng bỏ test**.

- [ ] **Step 6: Kiểm tay trên dev server**

Run: `npm run dev`, mở một bài đọc, kiểm tab Network → Response Headers có
`Content-Security-Policy`, và **khối video YouTube cũ vẫn phát được**. Nếu console báo chặn frame,
sửa `frame-src` chứ **không** gỡ CSP.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/lib/csp.ts src/lib/csp.test.ts next.config.ts
git add src/lib/csp.ts src/lib/csp.test.ts next.config.ts
git commit -m "feat(embed): CSP frame-src theo allowlist + frame-ancestors self"
```

---

### Task 8: Kiểm thử toàn tuyến + Decision Log + memory

**Files:**

- Modify: `docs/changelogs.html` (append vào đuôi `DECISIONS[]`)
- Modify: `docs/superpowers/specs/2026-08-04-external-embed-block-design.md` (đổi trạng thái)
- Modify: memory ngoài repo

- [ ] **Step 1: Chạy toàn bộ test + lint + build**

```bash
npm run test:run && npm run lint && npm run build
```

Expected: 0 đỏ. Mốc tham chiếu D-296 là **573 file / 6002 test, 0 đỏ** — mọi đỏ mới là của nhánh này.
(Đã biết flaky sẵn: save-flow trong `QuizEditor.test.tsx` / `CourseEditor.test.tsx`.)

- [ ] **Step 2: Kiểm coverage phần code mới**

```bash
npm run test:coverage
```

Expected: code mới đạt ~70% **branches** (D-234). **Tuyệt đối không** hạ
`coverage-baseline.json` hay floor trong `vitest.config.ts` để làm xanh.

- [ ] **Step 3: Kiểm tay trên dev — đủ 4 vai**

Với `npm run dev`, xác nhận từng vai:

1. `teacher` chủ khoá **premium** → `/teach/lessons/<id>` → nút nhúng mở → dán URL PhET → chèn → lưu.
2. Mở `/courses/<slug>/learn?lesson=<id>` bằng tài khoản **student** → thấy tấm bìa, bấm "Tải nội
   dung" → PhET chạy → cuộn qua được trên khung hẹp.
3. `teacher` chủ khoá **free** → nút hiện ổ khoá, bấm ra `/upgrade`.
4. **co-teacher ACCEPTED** tier free trong khoá của chủ premium → nút **mở**.
5. `admin` → nút mở; dán URL ngoài allowlist → lỗi ở tầng field, không chèn được.

- [ ] **Step 4: Append Decision Log**

`Edit` phần đuôi `];` của mảng `DECISIONS[]` trong `docs/changelogs.html` — **không đọc cả file**
(~100k token). Kiểm id kế tiếp bằng: `grep -o '"id":"D-[0-9]*"' docs/changelogs.html | tail -3`.

```js
,{ "id":"D-<n>", "date":"2026-08-04", "decision":"**Khối nhúng nội dung ngoài (external embed) cho bài đọc.** Node Tiptap `externalEmbed` + allowlist code-owned `src/configs/embed-allowlist.ts`, resolver dùng chung `src/lib/embed-source.ts` cho editor / renderer học sinh / validate server. Gate `external_embed` cho **premium**+, resolve trên tier **chủ khoá** (`useOwnerFeature`) và **chỉ ở client** — server chỉ thực thi allowlist. Pha 1 bật 5 nguồn đã xác minh bằng URL nhúng thật: PhET, GeoGebra, Desmos, Scratch, Padlet.",
   "notes":"Owner chốt 3 điều: (1) chủ khoá xuống hạng thì nội dung embed cũ VẪN render, chỉ chặn chèn mới — với gate client-only thì điều này tự động đúng vì server không strip gì; (2) không đóng góp tiến độ/điểm ở pha này; (3) không kiểm X-Frame-Options lúc lưu (để pha 2 khi mở allowlist). ĐÁNH ĐỔI ĐÃ CHẤP NHẬN: chủ khoá free gọi thẳng API vẫn lưu được node embed — thiệt hại thuần thương mại, không có rủi ro an toàn vì allowlist chặn vô điều kiện. Phương án dự phòng nếu sau này thành vấn đề: gate-theo-diff (đọc doc cũ từ R2, chỉ chặn URL chưa từng có mặt). Đây là ngoại lệ CÓ CHỦ ĐÍCH với D-219 ở vế server; vế client vẫn theo D-219. Bẫy: `renderDoc.tsx` nhánh `default` trả `<span>` rỗng cho atom node lạ ⇒ quên khai case thì giáo viên preview thấy đủ mà học sinh thấy trống (D-213). CSP là CSP ĐẦU TIÊN của repo, cố ý chỉ có `frame-src` + `frame-ancestors` — thêm `script-src` sẽ vỡ Emotion/Next inline; `frame-src` phải giữ youtube-nocookie + player.vimeo hoặc khối video đang chạy sẽ chết. Azota + Google Docs + Wordwall + Quizizz + Genially + CodePen để `verified:false` vì CHƯA thử được URL nhúng thật — header trang gốc không đại diện cho URL nhúng (docs.google.com trả SAMEORIGIN ở root).",
   "tags":["Authoring","Security","Entitlements"] }
```

- [ ] **Step 5: Đổi trạng thái spec**

Trong `docs/superpowers/specs/2026-08-04-external-embed-block-design.md`, đổi dòng trạng thái
thành: `> Ngày: 2026-08-04 · Trạng thái: **ĐÃ IMPLEMENT** (D-<n>)`.

- [ ] **Step 6: Ghi memory (ngoài repo)**

Tạo `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\external-embed-epic.md`
(frontmatter `type: project`) ghi: trạng thái epic, **6 nguồn còn `verified:false` và cần gì để bật**
(URL nhúng thật), đánh đổi gate client-only, và việc CSP đầu tiên của repo đã vào production.
Thêm một dòng chỉ mục vào `MEMORY.md` cùng thư mục.

- [ ] **Step 7: Commit**

```bash
git add docs/changelogs.html docs/superpowers/specs/2026-08-04-external-embed-block-design.md
git commit -m "docs(embed): D-<n> khối nhúng nội dung ngoài + đóng spec"
```

---

## Self-Review

**Spec coverage:**

| Mục spec                                                                       | Task                                   |
| ------------------------------------------------------------------------------ | -------------------------------------- |
| §5 allowlist + cờ `verified` + quy tắc xác minh                                | 1                                      |
| §6.1 node + renderDoc + toolbar                                                | 4, 5                                   |
| §6.2 gate client-only, server chỉ allowlist                                    | 5, 6                                   |
| §6.3 fail-closed lúc đọc (phủ cả backup/restore)                               | 3 (`ExternalEmbed` resolve lúc render) |
| §6.4 CSP `frame-src` + `frame-ancestors`                                       | 7                                      |
| §7 click-to-load, nhãn nguồn, mở tab mới, lỗi tầng field, ổ khoá không disable | 3, 5                                   |
| §8 test đủ 4 vai                                                               | 5, 6, 8                                |
| §9.1 nội dung cũ không vỡ                                                      | 6 (test 200 cho chủ khoá free)         |
| §9.4 không kiểm `X-Frame-Options`                                              | — (cố ý không có task)                 |
| §9.7 Azota hoãn                                                                | 1 (`verified: false`)                  |

**Gap đã biết, cố ý để lại:** §7 "nút toàn màn hình" và "lớp phủ chạm để tương tác" trên mobile
**chưa có task riêng** — `allowFullScreen` đã bật ở Task 3 nên trình duyệt di động vẫn có nút
fullscreen gốc của nội dung nhúng. Nếu kiểm tay ở Task 8 Step 3.2 cho thấy bẫy cuộn thật, thêm một
task 3b: lớp phủ trong suốt bắt `pointer-events` cho tới lần chạm đầu tiên.

**Type consistency:** `EmbedSource` / `resolveEmbedSource` / `embedHosts` (Task 1) được dùng nguyên
tên ở Task 3, 5, 6, 7. `collectBlockedEmbedUrls` (Task 6) chỉ dùng trong Task 6. Node type
`"externalEmbed"` khớp giữa Task 4 (định nghĩa + renderDoc) và Task 5 (`insertContent`) và Task 6
(guard). Attrs `{ url, title, caption }` khớp cả bốn nơi.

**Placeholder scan:** hai chỗ cố ý để engineer tự xác minh thay vì đoán — `order` trong seed
(Task 2 Step 4) và chữ ký `jsonError` (Task 6 Step 5) — cả hai đều kèm lệnh `grep` cụ thể để tra.
