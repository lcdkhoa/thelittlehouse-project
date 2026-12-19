// ─── Multi-brand white-label — shared types (D-154) ─────────────────────────
// Pure types, client-safe. A brand is a CODE-OWNED bundle of identity data:
// tier-1 color ramps, hand-tuned semantic schemes, fonts, assets, email/site
// naming and feature-surface flags. There is deliberately NO runtime API that
// writes brand config — re-branding is a code change (security: customers can
// never inject assets/colors).
//
// Brand ≠ tenant: all brands share one app, one DB, one catalog and one RBAC
// model. A brand only changes what the product LOOKS like (resolved per
// request from the Host header — see registry.ts / server.ts).
// ─────────────────────────────────────────────────────────────────────────────

// Type-only import: erased at compile time, so this does NOT create a runtime
// cycle with `src/styles/page-pattern.ts` (which imports `BrandRamps` back).
import type { PagePatternKey } from "@/styles/page-pattern";
import type { ShapeTokens } from "@/styles/shape";

/** Add a new white-label customer here + one entry in `registry.ts` (D-378). */
export type BrandId = "nha-nho";

export type RampShade = 50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;

/** A tier-1 color ramp (50 → 900, optionally 950). */
export type Ramp = Record<RampShade, string> & { 950?: string };

/** The neutral ramp additionally carries pure white (0) and the darkest page ground (950). */
export type NeutralRamp = Record<RampShade, string> & { 0: string; 950: string };

export interface BrandRamps {
  primary: Ramp;
  accent: Ramp;
  premium: Ramp;
  neutral: NeutralRamp;
  success: Ramp;
  error: Ramp;
  info: Ramp;
}

export interface SemanticColor {
  main: string;
  light: string;
  dark: string;
  contrastText: string;
}

export interface SkinShape extends ShapeTokens {
  radius: { xs: number; sm: number; md: number; lg: number; xl: number; pill: number };
  text: { "2xs": string; xs: string; sm: string; md: string; base: string; lg: string; xl: string };
  /** Nhân với độ đậm của bóng. 1 = như hiện tại. */
  shadowStrength: number;
}

/**
 * Tier-2 semantic scheme. Hand-tuned per brand — every main/contrastText pair
 * must be AA-verified (see docs/design_philosophy.md §3). The app is light-only.
 */
export interface SemanticScheme {
  primary: SemanticColor;
  secondary: SemanticColor;
  success: SemanticColor;
  warning: SemanticColor;
  error: SemanticColor;
  info: SemanticColor;
  background: {
    default: string;
    paper: string;
    body: string;
    header: string;
    footer: string;
    /**
     * Hoa văn nền trang (D-354 pha 4) — chỉ là một KHOÁ, chuỗi CSS dựng từ ramp
     * ở `src/styles/page-pattern.ts`. **Bắt buộc**, không optional: để optional
     * thì một bộ quên khai sẽ đẩy `undefined` vào chuỗi `background-image`
     * (spec §7.2). Cố ý không có hoa văn thì khai tường minh `"none"`.
     */
    pattern: PagePatternKey;
  };
  text: {
    primary: string;
    secondary: string;
    disabled: string;
  };
  divider: string;
  action: {
    hover: string;
    selected: string;
    focus: string;
  };
  table: {
    headerBg: string;
    headerText: string;
    rowBg: string;
  };
}

export interface BrandConfig {
  id: BrandId;
  /**
   * Exact-match host allowlist (lowercase, no port). Any host not claimed by
   * a brand resolves to the DEFAULT brand — never trust anything but the Host
   * header validated against this list.
   */
  hostnames: readonly string[];
  siteName: string;
  siteTitle: string;

  ramps: BrandRamps;
  semantic: SemanticScheme;
  shape: SkinShape;
  /** `r,g,b` triple tinting elevation shadows. */
  shadowRgbLight: string;

  /**
   * Font family stacks. Each next/font declaration uses its own per-font CSS
   * variable (e.g. `--font-plex-mono` for IBM Plex Mono), while the active-skin
   * aliases (`--font-display`/`--font-body`/`--font-mono`) are emitted at `:root`
   * and per-subtree. Never share a name between a next/font `variable` and an
   * active-skin alias (self-reference ⇒ empty var).
   */
  fonts: { display: string; body: string; mono: string };

  assets: {
    /** <link rel="icon"> href. */
    favicon: string;
    /** Header/landing logo (optional — the default brand renders a text logo). */
    logo?: string;
    /** Landing hero mascot: looping video clip (default brand) … */
    mascotClip?: string;
    /** … or a static image (client brand until real assets arrive). */
    mascotImage?: string;
  };

  /** Branding of the three auth emails (verification / magic link / reset).
   *  Admin + billing emails always use the default brand — billing is the owner's. */
  email: { name: string };

  /** Kênh liên hệ của brand. Mỗi trường vắng mặt ⇒ chỗ dùng nó không render,
   *  chứ KHÔNG render một đường dẫn chết. Bật = thêm một dòng ở brand tương ứng,
   *  không sửa component.
   *  - `messengerUrl`: popover "?" của header (owner chốt 2026-08-09, URL để sau).
   *  - `email`: chân trang landing (D-388). */
  support?: { messengerUrl?: string; email?: string };

  /** Kênh mạng xã hội hiện ở chân trang landing (D-388). Owner chốt 2026-08-15:
   *  dựng sẵn CHỖ, kênh xây sau — nên giá trị vắng mặt là trạng thái BÌNH THƯỜNG
   *  và chân trang vẽ biểu tượng mờ kèm chú thích "sắp có", không phải link `#`. */
  social?: { facebook?: string; zalo?: string; youtube?: string };

  flags: {
    /** false → hide/redirect all billing surfaces (/pricing, /upgrade,
     *  /account/payment, client upsells). Brand hygiene, NOT a security
     *  boundary — server-side billing/RBAC is brand-agnostic. */
    billing: boolean;
    /** false → hide social sign-in buttons (OAuth redirect URIs are only
     *  registered for the default brand's domain). */
    socialLogin: boolean;
  };
}
