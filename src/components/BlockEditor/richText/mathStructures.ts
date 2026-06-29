// Word-style math structure catalog for the floating math toolbar (replaces
// MathLive's on-screen virtual keyboard — see docs/editor-rich-content.md §6,
// Decision Log B1). Each item's `latex` is inserted into the focused MathLive
// field via `field.insert(...)`; the token `#?` becomes an editable placeholder
// (Tab moves between placeholders — native MathLive). Previews replace `#?`
// with `\square`, which KaTeX renders as Word's empty box. Category + group
// labels come from i18n `editor.mathStructures.*`.

export type MathStructureCategoryKey =
  | "fraction"
  | "script"
  | "radical"
  | "integral"
  | "largeOp"
  | "bracket"
  | "function"
  | "accent"
  | "limitLog"
  // | "operator"
  | "matrix";
// | "symbol"
// | "greek";

export interface MathStructure {
  /** LaTeX inserted into the field; may contain `#?` placeholder tokens. */
  latex: string;
}

export interface MathStructureCategory {
  key: MathStructureCategoryKey;
  /** Representative LaTeX rendered as the toolbar button icon. */
  repr: string;
  items: readonly MathStructure[];
}

/** Replace MathLive `#?` placeholders with KaTeX-renderable boxes for previews. */
export function toPreviewLatex(latex: string): string {
  return latex.replace(/#\?/g, "\\square");
}

const s = (latex: string): MathStructure => ({ latex });

export const MATH_STRUCTURES: readonly MathStructureCategory[] = [
  {
    key: "fraction",
    repr: "\\frac{x}{y}",
    items: [
      s("\\frac{#?}{#?}"),
      s("{#?}/{#?}"),
      s("\\frac{dy}{dx}"),
      s("\\frac{\\partial #?}{\\partial #?}"),
      s("\\frac{\\Delta #?}{\\Delta #?}"),
      s("\\frac{\\pi}{2}"),
    ],
  },
  {
    key: "script",
    repr: "x^{2}",
    items: [
      s("#?^{#?}"),
      s("#?_{#?}"),
      s("#?_{#?}^{#?}"),
      s("{}^{#?}_{#?}#?"),
      s("#?^{2}"),
      s("e^{#?}"),
    ],
  },
  {
    key: "radical",
    repr: "\\sqrt{x}",
    items: [s("\\sqrt{#?}"), s("\\sqrt[#?]{#?}"), s("\\sqrt[3]{#?}"), s("\\sqrt[#?]{#?_{#?}}")],
  },
  {
    key: "integral",
    repr: "\\int",
    items: [
      s("\\int #?\\,d#?"),
      s("\\int_{#?}^{#?} #?\\,d#?"),
      s("\\iint #?\\,d#?"),
      s("\\iiint #?\\,d#?"),
      s("\\oint #?\\,d#?"),
      s("\\int_{#?}^{#?}"),
    ],
  },
  {
    key: "largeOp",
    repr: "\\sum",
    items: [
      s("\\sum_{#?}^{#?} #?"),
      s("\\sum_{#?} #?"),
      s("\\prod_{#?}^{#?} #?"),
      s("\\coprod_{#?}^{#?} #?"),
      s("\\bigcup_{#?}^{#?} #?"),
      s("\\bigcap_{#?}^{#?} #?"),
    ],
  },
  {
    key: "bracket",
    repr: "(\\square)",
    items: [
      s("\\left(#?\\right)"),
      s("\\left[#?\\right]"),
      s("\\left\\{#?\\right\\}"),
      s("\\left|#?\\right|"),
      s("\\left\\|#?\\right\\|"),
      s("\\left\\langle #?\\right\\rangle"),
      s("\\left\\lceil #?\\right\\rceil"),
      s("\\left\\lfloor #?\\right\\rfloor"),
      s("\\binom{#?}{#?}"),
      s("\\begin{cases}#?&#?\\\\#?&#?\\end{cases}"),
    ],
  },
  {
    key: "function",
    repr: "\\sin",
    items: [
      s("\\sin(#?)"),
      s("\\cos(#?)"),
      s("\\tan(#?)"),
      s("\\csc(#?)"),
      s("\\sec(#?)"),
      s("\\cot(#?)"),
      s("\\arcsin(#?)"),
      s("\\arccos(#?)"),
      s("\\arctan(#?)"),
      s("\\sinh(#?)"),
      s("\\cosh(#?)"),
      s("\\tanh(#?)"),
    ],
  },
  {
    key: "accent",
    repr: "\\hat{a}",
    items: [
      s("\\hat{#?}"),
      s("\\bar{#?}"),
      s("\\vec{#?}"),
      s("\\dot{#?}"),
      s("\\ddot{#?}"),
      s("\\tilde{#?}"),
      s("\\overline{#?}"),
      s("\\underline{#?}"),
      s("\\overrightarrow{#?}"),
      s("\\overleftarrow{#?}"),
      s("\\widehat{#?}"),
      s("\\widetilde{#?}"),
    ],
  },
  {
    key: "limitLog",
    repr: "\\lim",
    items: [
      s("\\lim_{#? \\to #?} #?"),
      s("\\lim_{#? \\to \\infty} #?"),
      s("\\log_{#?} #?"),
      s("\\log #?"),
      s("\\ln #?"),
      s("\\max_{#?} #?"),
      s("\\min_{#?} #?"),
    ],
  },
  // {
  //   key: "operator",
  //   repr: "\\pm",
  //   items: [
  //     s("\\pm"),
  //     s("\\mp"),
  //     s("\\times"),
  //     s("\\div"),
  //     s("\\cdot"),
  //     s("\\ast"),
  //     s("\\circ"),
  //     s("\\oplus"),
  //     s("\\otimes"),
  //     s("="),
  //     s("\\neq"),
  //     s("\\approx"),
  //     s("\\equiv"),
  //     s("\\leq"),
  //     s("\\geq"),
  //     s("\\ll"),
  //     s("\\gg"),
  //     s("\\propto"),
  //     s("\\to"),
  //     s("\\mapsto"),
  //     s("\\Rightarrow"),
  //     s("\\Leftrightarrow"),
  //     s("\\in"),
  //     s("\\notin"),
  //     s("\\subseteq"),
  //     s("\\cup"),
  //     s("\\cap"),
  //     s("\\forall"),
  //     s("\\exists"),
  //     s("\\neg"),
  //   ],
  // },
  {
    key: "matrix",
    repr: "\\begin{bmatrix}a&b\\\\c&d\\end{bmatrix}",
    items: [
      s("\\begin{matrix}#?&#?\\\\#?&#?\\end{matrix}"),
      s("\\begin{pmatrix}#?&#?\\\\#?&#?\\end{pmatrix}"),
      s("\\begin{bmatrix}#?&#?\\\\#?&#?\\end{bmatrix}"),
      s("\\begin{vmatrix}#?&#?\\\\#?&#?\\end{vmatrix}"),
      s("\\begin{pmatrix}#?&#?&#?\\\\#?&#?&#?\\\\#?&#?&#?\\end{pmatrix}"),
      s("\\begin{pmatrix}#?\\\\#?\\end{pmatrix}"),
      s("\\begin{pmatrix}#?\\\\#?\\\\#?\\end{pmatrix}"),
      s("\\begin{pmatrix}#?&#?&#?\\end{pmatrix}"),
      s("\\begin{pmatrix}1&0\\\\0&1\\end{pmatrix}"),
      s("\\begin{pmatrix}#?&\\cdots&#?\\\\\\vdots&\\ddots&\\vdots\\\\#?&\\cdots&#?\\end{pmatrix}"),
    ],
  },
  // {
  //   key: "symbol",
  //   repr: "\\infty",
  //   items: [
  //     s("\\infty"),
  //     s("\\partial"),
  //     s("\\nabla"),
  //     s("\\emptyset"),
  //     s("\\varnothing"),
  //     s("\\angle"),
  //     s("\\perp"),
  //     s("\\parallel"),
  //     s("^{\\circ}"),
  //     s("\\hbar"),
  //     s("\\ell"),
  //     s("\\Re"),
  //     s("\\Im"),
  //     s("\\aleph"),
  //     s("\\mathbb{R}"),
  //     s("\\mathbb{N}"),
  //     s("\\mathbb{Z}"),
  //     s("\\mathbb{Q}"),
  //     s("\\mathbb{C}"),
  //     s("\\ldots"),
  //     s("\\cdots"),
  //     s("\\therefore"),
  //     s("\\because"),
  //     s("\\sim"),
  //     s("\\cong"),
  //   ],
  // },
  // {
  //   key: "greek",
  //   repr: "\\alpha",
  //   items: [
  //     s("\\alpha"),
  //     s("\\beta"),
  //     s("\\gamma"),
  //     s("\\delta"),
  //     s("\\epsilon"),
  //     s("\\varepsilon"),
  //     s("\\zeta"),
  //     s("\\eta"),
  //     s("\\theta"),
  //     s("\\vartheta"),
  //     s("\\iota"),
  //     s("\\kappa"),
  //     s("\\lambda"),
  //     s("\\mu"),
  //     s("\\nu"),
  //     s("\\xi"),
  //     s("\\pi"),
  //     s("\\rho"),
  //     s("\\sigma"),
  //     s("\\tau"),
  //     s("\\upsilon"),
  //     s("\\phi"),
  //     s("\\varphi"),
  //     s("\\chi"),
  //     s("\\psi"),
  //     s("\\omega"),
  //     s("\\Gamma"),
  //     s("\\Delta"),
  //     s("\\Theta"),
  //     s("\\Lambda"),
  //     s("\\Xi"),
  //     s("\\Pi"),
  //     s("\\Sigma"),
  //     s("\\Phi"),
  //     s("\\Psi"),
  //     s("\\Omega"),
  //   ],
  // },
];
