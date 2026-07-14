// Shared geometry for the full-bleed /help shell (D-185). The rail is fixed, so
// the content column offsets itself by exactly this width — both sides read the
// number from here rather than repeating a magic value.

/** Fixed left navigation rail, from `md` up. */
export const HELP_RAIL_WIDTH = 288;
/** Sticky table of contents, from `lg` up. */
export const HELP_TOC_WIDTH = 288;
/** Cap on the prose column — wide enough for readable screenshots, narrow enough to read. */
export const HELP_CONTENT_MAX = 1120;
/** Content + TOC together; centered in whatever space is left on very wide screens. */
export const HELP_BLOCK_MAX = 1520;
