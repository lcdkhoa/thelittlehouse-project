// ─── Reading-time estimator ─────────────────────────────────────────────────
// Estimates how long an MDX article takes to read, combining a word-based model
// for prose with an image-time model — the widely-used Medium approach:
//
//   • Words:  WORDS_PER_MINUTE reading speed. 200 wpm is the value used by the
//             popular `reading-time` npm package; it is conservative enough for
//             the mixed/technical prose we publish (and for Vietnamese, where
//             each syllable is space-separated and counts as one "word").
//   • Images: 12s for the 1st image, decreasing 1s per subsequent image down to
//             a 3s floor (Medium's image-weighting model). Acknowledges that the
//             first images on a page get more attention than later ones.
//
// MDX markup (code fences, inline code, JSX/HTML tags, link URLs, markdown
// markers) is stripped before counting words so syntax never inflates the
// estimate. Frontmatter is excluded upstream — the store only holds the body.
// ─────────────────────────────────────────────────────────────────────────────

const WORDS_PER_MINUTE = 200;
const FIRST_IMAGE_SECONDS = 12;
const MIN_IMAGE_SECONDS = 3;

export interface ReadTimeStats {
  /** Estimated minutes, rounded to the nearest minute (minimum 1). */
  minutes: number;
  /** Word count of the prose (markup stripped). */
  words: number;
  /** Number of images detected. */
  images: number;
  /** Raw seconds before rounding (words + images). */
  seconds: number;
}

// Markdown images: ![alt](url) · HTML/JSX: <img ...> · custom <Image .../> comp.
const MD_IMAGE_RE = /!\[[^\]]*\]\([^)]*\)/g;
const TAG_IMAGE_RE = /<(?:img|Image)\b[^>]*>/gi;

function countImages(src: string): number {
  return (src.match(MD_IMAGE_RE)?.length ?? 0) + (src.match(TAG_IMAGE_RE)?.length ?? 0);
}

/** Total seconds for `n` images using Medium's decreasing-attention curve. */
function imageSeconds(n: number): number {
  let total = 0;
  for (let i = 0; i < n; i++) {
    total += Math.max(FIRST_IMAGE_SECONDS - i, MIN_IMAGE_SECONDS);
  }
  return total;
}

function countWords(src: string): number {
  const text = src
    .replace(/```[\s\S]*?```/g, " ") // fenced code blocks
    .replace(/`[^`]*`/g, " ") // inline code
    .replace(MD_IMAGE_RE, " ") // images counted separately
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // links → keep text, drop URL
    .replace(/<[^>]+>/g, " ") // JSX / HTML tags
    .replace(/[#>*_~`|-]/g, " "); // markdown / table markers

  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** Full breakdown of the reading-time estimate for the given MDX body. */
export function getReadTimeStats(content: string): ReadTimeStats {
  const images = countImages(content);
  const words = countWords(content);
  const seconds = (words / WORDS_PER_MINUTE) * 60 + imageSeconds(images);
  const minutes = Math.max(1, Math.round(seconds / 60));
  return { minutes, words, images, seconds };
}

/** Estimated read time in whole minutes (minimum 1). */
export function calculateReadTime(content: string): number {
  return getReadTimeStats(content).minutes;
}
