import type { Theme } from "@mui/material/styles";

// ─── MDX Editor Design Tokens ─────────────────────────────────────────────────
// Single source of truth for the editor chrome's accent + surfaces, so the
// header / toolbar / drawer / canvas stay perfectly in sync.
//
// The accent is INDIGO (matching ActionButton's primary gradient + ModernDialog),
// which is the app's established "action" color. Surfaces follow the Ink & Mist
// palette (light: blue-tinted whites; dark: GitHub carbon).
// ─────────────────────────────────────────────────────────────────────────────

export interface EditorTokens {
  accent: {
    main: string; // solid accent (icons active, cursor, focus ring)
    soft: string; // hover/selected background tint
    softer: string; // very subtle background (active line)
    border: string; // chrome dividers / hairlines
    borderSoft: string; // softer hairline (split divider)
    gradient: string; // primary action gradient
  };
  surface: {
    page: string; // outermost editor background
    panel: string; // writing/preview panel background
    raised: string; // raised group / card surface (toolbar pills, fields)
    chrome: string; // header / toolbar bar background (glassy)
    border: string; // solid borders (cards, fields, thumbnails)
  };
}

const light: EditorTokens = {
  accent: {
    main: "#4F46E5",
    soft: "rgba(79,70,229,0.08)",
    softer: "rgba(79,70,229,0.04)",
    border: "rgba(79,70,229,0.12)",
    borderSoft: "rgba(79,70,229,0.10)",
    gradient: "linear-gradient(90deg, #4F46E5 0%, #4338CA 100%)",
  },
  surface: {
    page: "#F7F8FC",
    panel: "#FFFFFF",
    raised: "#EEF0F8",
    chrome: "rgba(255,255,255,0.85)",
    border: "#E2E5F1",
  },
};

const dark: EditorTokens = {
  accent: {
    main: "#A5B4FC",
    soft: "rgba(165,180,252,0.10)",
    softer: "rgba(165,180,252,0.04)",
    border: "rgba(165,180,252,0.14)",
    borderSoft: "rgba(165,180,252,0.10)",
    gradient: "linear-gradient(90deg, #A5B4FC 0%, #6366F1 100%)",
  },
  surface: {
    page: "#0F1020",
    panel: "#16182B",
    raised: "#21243C",
    chrome: "rgba(15,16,32,0.85)",
    border: "#2C3052",
  },
};

/** Pick the editor token bag for the current palette mode. */
export const edt = (theme: Theme): EditorTokens =>
  theme.palette.mode === "dark" ? dark : light;

/** Raw bags (for non-theme contexts, e.g. the CodeMirror theme builder). */
export const editorTokens = { light, dark };
