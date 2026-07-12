// ─── Per-subtree CSS-variable override for a theme skin (D-181) ───────────────
// The app runs MUI cssVariables mode (vars at :root). To re-skin a SUBTREE we
// redefine those vars on a wrapper (see SkinThemeProvider) — exactly the
// "scoped runtime override" hook theme.ts anticipates.
//
// Source of the `--mui-*` values: the theme's own generateStyleSheets() (spike-
// confirmed shape: Array<{ ":root": Record<cssVar, value> }>, real hex values),
// so variable names/channels stay in perfect parity with what MUI emits itself.
import { semanticCssVars } from "@/styles/semantic";
import { createThemeSkin } from "@/styles/theme";
import { getThemeSkin } from "./registry";

type StyleSheet = Record<string, Record<string, string>>;

function muiVars(themeId?: string | null): Record<string, string> {
  const theme = createThemeSkin(themeId) as unknown as {
    generateStyleSheets?: () => StyleSheet[];
  };
  const out: Record<string, string> = {};
  if (typeof theme.generateStyleSheets !== "function") return out;
  for (const sheet of theme.generateStyleSheets()) {
    for (const selector of Object.keys(sheet)) {
      for (const [k, val] of Object.entries(sheet[selector])) {
        if (k.startsWith("--mui-")) out[k] = val;
      }
    }
  }
  return out;
}

const cache = new Map<string, Record<string, string>>();

/** The full CSS-variable override map to scope a skin onto a subtree wrapper. */
export function skinCssVars(themeId?: string | null): Record<string, string> {
  const key = String(themeId ?? "default");
  let vars = cache.get(key);
  if (!vars) {
    const skin = getThemeSkin(themeId);
    vars = {
      ...muiVars(themeId),
      ...semanticCssVars(skin),
      // Re-point the active-skin font aliases at this skin's stacks.
      "--font-display": skin.fonts.display,
      "--font-body": skin.fonts.body,
      "--font-mono": skin.fonts.mono,
    };
    cache.set(key, vars);
  }
  return vars;
}
