# ✍️ Rich-Content Editor — Math, Symbols & Color

> **Status:** Living spec for the "advanced authoring" epic — math equations, science
> symbols, sub/superscript, and text color/highlight in the block editor. Read this
> before touching `src/components/BlockEditor/**`, `renderDoc.tsx`, the quiz editor, or
> discussion media. Pairs with the north star (`learning-platform-redesign.md`) — the
> umbrella decision is **D-89** there; phase-level decisions are logged here in §7.

Related: [`learning-platform-redesign.md`](./learning-platform-redesign.md) (north star, §3 authoring,
§9 decision log) · [`design_philosophy.md`](./design_philosophy.md) (Nhà Nhỏ tokens).

---

## 1. Why

Teachers of natural-science subjects (math, physics, chemistry) asked for capabilities the
current editor lacks (it has headings, bold/italic/strike, lists, quote, code, align, callout,
image, video, table, hr — see `Toolbar.tsx`):

1. **Math equations** — fractions, integrals, roots, matrices, limits, etc. — entered the way
   Microsoft Word's equation builder works: **visual, point-and-click, no LaTeX knowledge required**.
2. **Science symbols** — ±, ∞, ≠, ∈, →, Δ, ∇, Greek letters … and **sub/superscript** for
   chemistry/physics (H₂O, x², SO₄²⁻).
3. **Chemistry** — formulas and reaction equations (H₂O, 2H₂ + O₂ → 2H₂O, ions).
4. **Text color + highlight** — currently only plain headings/marks; no color.

These must appear in **reading lessons** and **quiz questions**, and discussions get a separate,
lightweight **image attach** (chat-style, for asking questions — not a full media surface).

## 2. Scope & non-goals

| In scope (this epic)                                         | Phase |
| ------------------------------------------------------------ | ----- |
| Text color + highlight (curated, dark-mode-safe palette)     | **A** |
| Subscript / superscript marks                                | **A** |
| Unicode symbol picker (math / Greek / arrows / chemistry)    | **A** |
| Visual math editor (MathLive) → LaTeX, rendered with KaTeX   | **B** |
| Chemistry formulas/equations via KaTeX **mhchem** (`\ce{…}`) | **B** |
| Inline LaTeX in quiz prompts/options (`$…$`)                 | **C** |
| Lightweight image attach in discussion messages              | **D** |

**Deferred / non-goals (see §8 — Phase E TODO):**

- **Molecular structure drawing (ChemDraw-style)** — benzene rings, bonds, structural formulas.
  Needs a dedicated chemistry editor (Ketcher/SMILES); roughly as large as Phases A–D combined.
  Explicitly **deferred** (user: "chưa gấp"). mhchem formulas + the ability to insert an _image_
  of a structure cover the near-term need.
- Free-form arbitrary hex color picker (rejected — see D-89/A1).
- Rich text / math inside discussion messages (discussion stays plain text + one image).
- Importing Word equations (OMML) — Word pastes equations as images/OMML, **not** LaTeX; no
  auto-conversion. Documented expectation, not a feature.

## 3. Architecture principles (do not violate)

1. **Renderer parity is mandatory.** Every new mark/node added to
   `src/components/BlockEditor/extensions/` MUST get a matching branch in
   `src/components/BlockEditor/render/renderDoc.tsx`, or stored content silently fails to render in
   the player. `renderDoc.tsx` is **server-compatible (no `"use client"`)** — keep it that way so
   the course player renders bodies on the server.

2. **Split "input" from "render".** Heavy _authoring_ widgets (MathLive's visual editor) load
   **only in the editor** (client, dynamic import). The _player_ renders the stored value with the
   lightweight, **server-side** KaTeX — it never loads MathLive. The stored document holds a plain
   **LaTeX string**, the neutral interchange format between the two.

3. **Marks vs nodes.** Color, highlight, subscript, superscript are **marks** (inline styling of a
   text range) — cheap, no NodeView. Math is a **node** (atomic, holds a `latex` attr; inline and
   block variants) — needs a NodeView for editing.

4. **Color governance — curated palette, dark-mode-safe.** No arbitrary hex. Colors are a fixed set
   derived from design tokens and applied as **CSS custom properties** (e.g. `var(--rc-text-red)`),
   so a single stored value renders correctly in **both light and dark themes** and meets contrast
   requirements. The editor and `renderDoc` resolve the same vars. (Rationale: a stored `#000`
   disappears in dark mode; a stored var flips with the theme.)

5. **Performance.** KaTeX CSS + self-hosted woff2 fonts; KaTeX and MathLive are **lazy-loaded** and
   never enter the global/site bundle. The player loads KaTeX only on pages whose body contains math.

6. **Security.** KaTeX runs with `throwOnError: false`, `trust: false` (no `\href`/`\includegraphics`
   escape hatches); it does not execute code. Stored docs are still validated as ProseMirror JSON.

## 4. Storage model (additive — no migration for A–C)

- Color/highlight/sub/sup are **marks** on existing text nodes — additive, old docs unaffected.
- Math is a new node type (`mathInline` / `mathBlock`) with `{ latex: string }` attrs, stored inline
  in the same ProseMirror JSON body in R2. Old docs simply don't contain it.
- Quiz prompts/options stay **plain strings** (no schema change) — math lives inline as `$…$`.
- **Phase D is the only DB change:** `DiscussionMessage.imageUrl` (nullable) + a migration.

## 5. Library choices

| Need                     | Library                                                                                    | Notes                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| Color / highlight        | `@tiptap/extension-text-style` + `@tiptap/extension-color` + `@tiptap/extension-highlight` | Official Tiptap v3 marks. We constrain the palette in the toolbar UI.                     |
| Sub / superscript        | `@tiptap/extension-subscript` + `@tiptap/extension-superscript`                            | Official Tiptap v3 marks.                                                                 |
| Symbol picker            | (none — in-house)                                                                          | Symbols are Unicode; a popover grid inserts plain text. No dependency.                    |
| Visual math input        | **MathLive** (`mathlive`, `<math-field>` web component)                                    | Word-like virtual keyboard + point-and-click; outputs LaTeX. Client-only, dynamic import. |
| Math render (both sides) | **KaTeX** (`katex`) + `katex/contrib/mhchem`                                               | `renderToString` is synchronous + server-safe; Khan-Academy-grade. mhchem = chemistry.    |

> **Why KaTeX over MathJax:** synchronous server render, far lighter, no layout-thrash; the
> industry default for static math. **Why MathLive for _input_:** it is the de-facto open-source
> visual equation editor and matches the Word point-and-click expectation, while still emitting
> LaTeX so the render path stays KaTeX-only.

## 6. Phases

> **Status (2026-06-29): Phases A–D shipped** (lint + build green, `renderDoc` parity verified).
> Phase E remains deferred (§8). **One action outstanding:** the Phase D DB migration
> (`prisma/migrations/20260628010000_add_discussion_image/`) is authored + the Prisma client is
> regenerated, but it has **not been applied to the database** — run `npm run db:migrate:deploy`
> before discussion image attach works in a deployed/runtime environment.

Each phase ends with `npm run lint` + `npm run build` green, `renderDoc` parity verified, and a
decision-log update (§7 here + D-89 umbrella in the north star).

### Phase A — Color, highlight, sub/superscript, symbols 🟢 (done)

- [x] Added `TextStyle`, `Color`, `Highlight` (multicolor), `Subscript`, `Superscript` to
      `buildExtensions()`.
- [x] Curated palette as theme-flipping CSS vars: `BlockEditor/richText/palette.ts`
      (`{ key, cssVar, value, light, dark }`); vars emitted into `:root` per mode by
      `theme.ts` `MuiCssBaseline` (`richColorVars(mode)`).
- [x] Toolbar: `ColorMenu` (text + highlight swatch popovers), subscript/superscript buttons, and
      `SymbolPicker` (tabs Toán/Hy Lạp/Mũi tên/Hóa học) inserting Unicode. i18n under
      `editor.toolbar.*` + `editor.symbolGroups.*`.
- [x] `renderDoc.tsx` `renderText()` handles `subscript`, `superscript`, `textStyle` (color),
      `highlight` — color values guarded against the `ALLOWED_COLOR_VALUES` allowlist.
- [x] i18n (vi/en).

### Phase B — Visual math (MathLive) + KaTeX render + mhchem 🟠 (done)

- [x] Added `katex` + `mathlive` deps. KaTeX fonts self-hosted; `katex/dist/katex.min.css` imported
      globally in `app/layout.tsx`; `katex/contrib/mhchem` side-imported in `render/renderLatex.tsx`.
- [x] Tiptap nodes `mathInline` + `mathBlock` (`{ latex }`), shared React NodeView
      (`extensions/MathNode.tsx`) mounting `<math-field>` via dynamic `import("mathlive")`
      (client-only). MathLive fonts copied to `public/mathlive-fonts`, sounds disabled.
- [x] `render/renderLatex.tsx` exports `renderLatexToHtml(latex, display)` + `<MathView>`
      (`katex.renderToString`, `throwOnError:false`, `trust:false`, `output:"htmlAndMathml"`),
      server-compatible; `renderDoc.tsx` renders `mathInline`/`mathBlock` through it.
- [x] Toolbar `MathButton` → menu (inline / block); inserts an empty math node that mounts MathLive.
- [x] mhchem available (`\ce{2H2 + O2 -> 2H2O}`).
- [x] MathLive dynamically imported (editor-only); player path uses KaTeX only.
- [x] i18n (`editor.toolbar.math`, `editor.math.*`).
- [x] **Input UX = Word-style structure menu, not the virtual keyboard (D B1).** The MathLive
      on-screen virtual keyboard + corner menu are disabled (`mathVirtualKeyboardPolicy="manual"`,
      `menuItems=[]`). A floating **structure toolbar** (`richText/MathStructureToolbar.tsx`, catalog
      in `richText/mathStructures.ts`) appears above a `<math-field>` while it is focused: categories
      (Fraction, Script, Radical, Integral, Large Operator, Bracket, Function, Accent, Limit/Log,
      Operator, Matrix) + Symbol/Greek tabs. Each item inserts a LaTeX template via
      `field.insert(latex, { selectionMode: "placeholder" })`; `#?` tokens become editable
      placeholders (Tab between them — native MathLive). Gallery icons are rendered with KaTeX
      (`#?` → `\square`), so previews look like Word's empty boxes. Physical typing still works.

> **Delta vs original spec:** KaTeX CSS is imported **globally** in the root layout (≈23KB; the
> heavier woff2 fonts still load on demand only when math glyphs appear) rather than lazily per
> page — far simpler and robust in the App Router, with negligible cost.

### Phase C — Inline LaTeX in quiz 🟢–🟠 (done)

- [x] `QuizEditor` fields stay plain strings. Convention `$…$` inline, `$$…$$` block, `\$` literal.
- [x] Shared `render/MathText.tsx` (`MathText` + `hasMath`) splits on the delimiters and renders math
      spans via `renderLatexToHtml`; isomorphic (server player + client editor).
- [x] Applied in `QuizRunner` to prompt, options (choice + true/false), and explanation. `QuizEditor`
      shows a live `MathPreview` + a syntax hint (`teach.quiz.mathHint`) under the **prompt** field.
- [x] Literal-`$` escaping documented in the hint.

> **Delta vs original spec:** live preview was added under the **prompt** field only (not every
> option/answer field) to avoid restructuring three option-row layouts; math still **renders** in
> options + explanation in the player, and the full quiz is visible via the existing preview.

### Phase D — Lightweight image attach in discussion 🟢 (done — migration pending apply)

- [x] Prisma: `DiscussionMessage.imageUrl String?`; client regenerated; migration authored
      (`20260628010000_add_discussion_image`). **Not yet applied to the DB** (see status note above).
- [x] API: `discussionMessageSchema` accepts optional `imageUrl` (URL, ≤2048) and allows an
      image-only message (body OR image, via `.refine`); POST stores it; GET/POST `shape()` returns it.
      New `POST /api/discussion/upload-image` allows **any authenticated user** (incl. students — the
      teacher `media/upload-image` forbids students), constrained to one ≤2MB jpg/png/webp/gif → Cloudinary `discussion/`.
- [x] UI: `Composer` attach button + upload + thumbnail-with-remove preview; `MessageItem` renders the
      image (click → lightbox dialog). No rich text, no math.
- [x] i18n (`courses.discussion.attachImage` / `imageUploadError` / `imageTitle`).

### Phase F — Quiz media (image/video on questions & answers) 🟢 (done — D-140)

Later addition (not in the original A–E plan). **Diverges from A4** on purpose: quiz media uses
**dedicated DB columns**, not the inline `$…$`-style marker A4 chose for math (owner picked the
column model for clean separation). Premium gate `quiz_media` (false/true/true).

- [x] Schema: additive nullable `mediaUrl String?` + `mediaKind QuizMediaKind?` (`IMAGE`/`VIDEO`) on
      `Question`, `QuestionOption`, `BankQuestion`, `BankQuestionOption`; matching-pair media in the
      existing `Question.data` JSON (`pairs[].leftMedia`/`rightMedia = {url,kind}`). Migration
      `20260704060000_quiz_media` (additive) via `db:migrate:deploy`.
- [x] One media slot per field. Image = Cloudinary (reuses `ImagePickerDialog` +
      `POST /api/media/upload-image`); video = YouTube/Vimeo/direct URL rendered by the shared
      `VideoEmbed`. Fields: prompt, choice/true-false answers, matching pair left+right. **Explanation
      is formula-only** (single question-level slot; explanation surfaces via the submit result, so a
      separate slot would need grader plumbing — deferred).
- [x] Gate `quiz_media` (registry+seed+`check-feature-sync`); `requireFeature` on quiz `PUT` + bank
      create/`PATCH` only when the payload carries media (`questionsUseMedia()` helper) — clearing is
      free (module_access_lock pattern).
- [x] Matching stays **graded by text value** (media decorative → grader unchanged). Learner `GET`
      carries media as parallel arrays (`lefts`/`leftsMedia`, shuffled `rights`/`rightsMedia`);
      `MatchingField` shuffles a shared index order so each right's media stays aligned.
- [x] UI: the per-field standalone formula icon → one **"Chèn"** button + menu (Công thức / Ảnh /
      Video, image/video lock-badged via `useFeature`); `MediaThumb` preview+remove; video paste-URL
      dialog with live `VideoEmbed` preview. Shared render component `src/components/quiz/QuizFieldMedia.tsx`
      (editor + player).
- [x] i18n vi/en (`teach.quiz.insert.*`, `features.names.quiz_media`).

## 7. Decision log (this epic)

Append-only. Umbrella entry in the north star is **D-89**; granular decisions here.

| ID  | Date       | Decision                                                                                                                                                                                                                                                                                                                                                                                                               | Rationale                                                                                                                                                                                                               |
| --- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | 2026-06-28 | **Curated, CSS-variable-backed color palette; no arbitrary hex picker.** Text + highlight colors are a fixed token-derived set stored as `var(--rc-*)`.                                                                                                                                                                                                                                                                | Dark-mode safety + accessibility/contrast + brand consistency. A stored hex breaks in the opposite theme.                                                                                                               |
| A2  | 2026-06-28 | **Math input = MathLive (visual), render = KaTeX (both editor preview + player); LaTeX string is the stored interchange.** MathLive client-only/lazy; KaTeX server-side.                                                                                                                                                                                                                                               | User wants Word-like point-and-click input; KaTeX keeps the player light + SSR-friendly. Decouples weight.                                                                                                              |
| A3  | 2026-06-28 | **Chemistry = KaTeX mhchem (`\ce{}`) only for now; structural drawing (Ketcher) deferred to Phase E.**                                                                                                                                                                                                                                                                                                                 | Formulas/equations cover the near-term ask; structure editor is a separate large effort (user: not urgent).                                                                                                             |
| A4  | 2026-06-28 | **Quiz keeps plain-string fields; math via inline `$…$` LaTeX rendered at display, not a block editor.**                                                                                                                                                                                                                                                                                                               | Preserves the quiz data model + grader; matches Moodle/Canvas convention. User agreed.                                                                                                                                  |
| A5  | 2026-06-28 | **Discussion gets a single lightweight image attach (chat-style), no rich text/math.**                                                                                                                                                                                                                                                                                                                                 | Discussion is for Q&A, not data sharing (user constraint). Minimal schema change (`imageUrl`).                                                                                                                          |
| B1  | 2026-06-29 | **Math input UX = Word-style floating structure menu; MathLive's on-screen virtual keyboard is disabled.** Refines A2 (keeps MathLive as the field + LaTeX interchange + KaTeX render — only the input affordance changes). Floating toolbar inserts LaTeX templates with `#?` placeholders; physical typing still works.                                                                                              | User: the virtual keyboard is cumbersome; Word's point-and-click structures are clearer. No storage/render change — MathLive still emits LaTeX.                                                                         |
| F1  | 2026-07-04 | **Quiz media (image/video on questions & answers) = dedicated DB columns, not inline markers — diverges from A4.** `mediaUrl`+`mediaKind` on `Question`/`QuestionOption`/bank mirrors; matching-pair media in `Question.data` JSON. Premium gate `quiz_media`; explanation formula-only; matching graded by text (media decorative). Single "Chèn" menu replaces the per-field formula icon. See north-star **D-140**. | Owner chose the column model over the `$…$` marker convention for clean separation + simpler render. Media purely visual → grader/attempt snapshot untouched; explanation slot deferred (needs submit-result plumbing). |

## 8. Phase E — DEFERRED (TODO, do not start without sign-off)

**Molecular structure drawing (ChemDraw-style).** Draw benzene rings, carbon chains, single/
double/triple bonds; output a structure (MOL/SMILES) + rendered image; new `chemStructure` block.

- Candidate: **Ketcher** (EPAM, open-source, React) — full structure editor; heavy (own bundle,
  outputs MOL/SMILES, render to SVG/PNG). Alternatives: SMILES-string + render lib, or simply
  inserting an uploaded image of a structure (covers most needs cheaply).
- Effort: ~ on par with Phases A–D combined. Revisit only when prioritized.
- Until then: chemistry is served by **mhchem** (Phase B) + image insert (Phase A/existing image block).
