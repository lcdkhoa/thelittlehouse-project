import {
  Baloo_2,
  Be_Vietnam_Pro,
  Bricolage_Grotesque,
  Comfortaa,
  IBM_Plex_Mono,
  Literata,
  Nunito,
  Playpen_Sans,
  Roboto_Slab,
  Space_Grotesk,
} from "next/font/google";

// ── Theme font union (self-hosted via next/font) — D-126/D-154/D-181 ──
// next/font requires static module-scope declarations. Because a theme SKIN is
// now selectable at runtime (D-181 — teacher theme selection), every theme font
// is declared here behind its OWN stable variable and ALL classes are attached
// to <html> for every request, so any skin can reference the exact family it
// needs. This is a deliberate, scoped reversal of the earlier "inactive brand
// fonts never download" optimization — the union is kept small (add a family
// only when a skin needs it).
// The per-skin `--font-display/body/mono` aliases are emitted at :root (host)
// and re-scoped per subtree (see src/styles/theme.ts + src/themes/skin-css-vars).

const fontBaloo2 = Baloo_2({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700", "800"],
  variable: "--font-baloo2",
  display: "swap",
});
const fontBeVn = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-bevn",
  display: "swap",
});
const fontNunito = Nunito({
  subsets: ["latin", "vietnamese"],
  variable: "--font-nunito",
  display: "swap",
});
const fontComfortaa = Comfortaa({
  subsets: ["latin", "vietnamese"],
  variable: "--font-comfortaa",
  display: "swap",
});
const fontRobotoSlab = Roboto_Slab({
  subsets: ["latin", "vietnamese"],
  variable: "--font-roboto-slab",
  display: "swap",
});
const fontLiterata = Literata({
  subsets: ["latin", "vietnamese"],
  variable: "--font-literata",
  display: "swap",
});
const fontBricolage = Bricolage_Grotesque({
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-bricolage",
  display: "swap",
});
// Mono is shared by all skins (code, IDs, data labels — has a vietnamese subset).
const monoFont = IBM_Plex_Mono({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
  display: "swap",
});

const fontPlaypen = Playpen_Sans({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "600"],
  variable: "--font-hand",
  display: "swap",
});
const fontSpaceGrotesk = Space_Grotesk({
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600", "700"],
  variable: "--font-space-grotesk",
  display: "swap",
});

export const ALL_FONT_CLASSES = `${fontBaloo2.variable} ${fontBeVn.variable} ${fontNunito.variable} ${fontComfortaa.variable} ${fontRobotoSlab.variable} ${fontLiterata.variable} ${fontBricolage.variable} ${monoFont.variable} ${fontPlaypen.variable} ${fontSpaceGrotesk.variable}`;
