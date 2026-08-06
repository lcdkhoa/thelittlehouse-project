import type { SxProps, Theme } from "@mui/material";

export type IconAnimation = "flicker" | "draw";

export interface IconProps {
  /** Width & height in px. Default 24. */
  size?: number;
  /** When set, the icon is an accessible image (role=img + <title>); otherwise decorative (aria-hidden). */
  title?: string;
  /** Self-running animation: "flicker" (flame) or "draw" (self-drawing stroke on [data-draw]). Suppressed under reduced-motion. */
  animate?: IconAnimation;
  className?: string;
  sx?: SxProps<Theme>;
  /** Escape hatch for tests to target a specific icon after a swap away from
   *  MUI (which auto-injects a testid); forwarded verbatim to the root svg. */
  "data-testid"?: string;
}

export type IconName =
  | "book-open"
  | "book"
  | "play"
  | "pause"
  | "headphones"
  | "help"
  | "chat"
  | "clock"
  | "heart"
  | "check"
  | "check-circle"
  | "x"
  | "arrow"
  | "users"
  | "flame"
  | "target"
  | "medal"
  | "crown"
  | "stack"
  | "lock"
  | "globe"
  | "alert"
  | "hourglass"
  | "upload"
  | "file"
  | "chevron"
  | "sprout"
  | "pencil"
  | "sparkle"
  | "search"
  | "filter"
  | "eye"
  | "trash"
  | "gear"
  | "external-link"
  | "chart-bar"
  | "grip"
  | "plus"
  | "folder"
  | "publish"
  | "restore"
  | "text"
  | "image"
  | "clipboard-check"
  | "radio-dot"
  | "check-square"
  | "true-false"
  | "blank"
  | "match"
  | "pie"
  | "calculator"
  | "video"
  | "download"
  | "palette"
  | "megaphone"
  | "user-plus"
  | "user-minus"
  | "paperclip"
  | "graduation-cap"
  | "menu"
  | "info"
  | "lightbulb"
  | "key"
  | "circle"
  | "calendar"
  | "maximize"
  | "minimize"
  | "send"
  | "quote"
  | "sticky-note"
  | "grade"
  | "bold"
  | "italic"
  | "bullet-list"
  | "numbered-list"
  | "more-vert"
  | "monitor"
  | "credit-card"
  | "log-out"
  | "ban"
  | "home"
  | "tag";
