"use client";

import { Box, MenuItem, Stack, Typography, alpha, useTheme } from "@mui/material";
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import QuizFieldMedia from "@/components/quiz/QuizFieldMedia";
import MathText from "@/components/BlockEditor/render/MathText";
import ModernTextField from "@/components/ModernTextField";
import { resolveMatchStyle, type MatchStyle } from "@/lib/matching-question";
import { pairMatches } from "@/lib/quiz-grade-core";

type Media = { url: string; kind: "IMAGE" | "VIDEO" };

/**
 * Matching question UI, in two styles (`style`, D-249):
 *
 * - `connect` (default, and what every question authored before D-249 gets): two
 *   columns of cards, each with a connector dot on its inner edge. The learner
 *   links a left card to a right card by dragging dot→dot or tapping one dot then
 *   the opposite one. Links are one-to-one (a right can only serve one left);
 *   same-column links are rejected. Connections are drawn as SVG lines and stay
 *   aligned on resize. Touch-friendly.
 * - `dropdown`: one `<Select>` per left row listing EVERY answer — the APTIS
 *   Multiple Matching layout. No canvas, no dots. Picking the same answer in two
 *   rows is deliberately allowed here (it is simply wrong when graded), unlike
 *   connect mode's enforced one-to-one, because that is how the real exam behaves.
 *
 * The right column may hold MORE entries than there are left rows: `extraRights`
 * distractors are merged in server-side (`assembleRights`). Both styles therefore
 * treat the two columns as independent lists, never as paired rows.
 *
 * Answer model (identical in both styles): `value[i]` = the right TEXT chosen for
 * left item i ("" = none).
 *
 * Review reveal (D-213 follow-up): once `correctPairs` is set, every left the
 * learner got wrong (including one left unanswered) shows its accepted right side
 * in a caption — the canvas connectors themselves stay learner-drawn-only
 * (correct/wrong colouring), not rebuilt into an answer key.
 */
type Side = "L" | "R";
type DotId = { col: Side; index: number };

/** Fisher–Yates shuffle (returns a new array). */
function shuffleArr<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function MatchingField({
  lefts,
  rights: rightsProp,
  leftsMedia = [],
  rightsMedia: rightsMediaProp = [],
  value,
  disabled = false,
  onSet,
  correctPairs,
  style = "connect",
  selectLabel,
}: {
  lefts: string[];
  rights: string[];
  leftsMedia?: (Media | null)[];
  rightsMedia?: (Media | null)[];
  value: string[];
  disabled?: boolean;
  onSet: (leftIndex: number, rightValue: string) => void;
  correctPairs?: { left: string; right: string }[];
  /** `connect` (default) = dot-to-dot canvas; `dropdown` = one select per row. */
  style?: MatchStyle;
  /** Placeholder label for the dropdowns; caller supplies the translated string. */
  selectLabel?: string;
}) {
  const theme = useTheme();
  // Shuffle the right column once on mount so its order differs from the authored
  // order (and from the left column). Stable across re-renders — answers are keyed
  // by right TEXT, so reordering display never affects grading. Shuffle a shared
  // index order so each right's media (rightsMedia) stays aligned with its text.
  const [{ rights, rightsMedia }] = useState(() => {
    const order = shuffleArr(rightsProp.map((_, i) => i));
    return {
      rights: order.map((i) => rightsProp[i]),
      rightsMedia: order.map((i) => rightsMediaProp[i] ?? null),
    };
  });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const leftDots = useRef<(HTMLElement | null)[]>([]);
  const rightDots = useRef<(HTMLElement | null)[]>([]);
  const dragging = useRef(false);
  const dragStart = useRef<DotId | null>(null);
  const downPos = useRef<{ x: number; y: number } | null>(null);

  const [lines, setLines] = useState<
    { x1: number; y1: number; x2: number; y2: number; key: string; color: string }[]
  >([]);
  const [pending, setPending] = useState<DotId | null>(null);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const [dragFrom, setDragFrom] = useState<{ x: number; y: number } | null>(null);

  const rightUsedBy = (rv: string) => value.findIndex((v) => v === rv);

  // Review reveal (owner directive, D-213 follow-up): the correct right-side for
  // every left the learner got wrong (including one left unconnected) — null when
  // there's no answer-key entry for that left (a malformed/legacy key) or the
  // learner's connection is already correct. Deliberately independent of
  // `pairCorrect` below (which assumes a non-empty `value[i]`, guarded by its own
  // callers) so an unconnected left doesn't disturb that invariant.
  const wrongLeftReveal = (i: number): string | null => {
    const expect = correctPairs?.find((p) => p.left === lefts[i])?.right;
    if (!expect) return null;
    return pairMatches(expect, value[i] ?? "") ? null : expect;
  };

  const center = (el: HTMLElement) => {
    const c = containerRef.current!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2 - c.left, y: r.top + r.height / 2 - c.top };
  };

  // Distinct hue per pair (golden-angle spacing) so many connections stay easy
  // to tell apart. After grading, correct = green / wrong = red overrides this.
  const colorFor = (i: number) => `hsl(${Math.round((i * 137.508) % 360)}, 68%, 52%)`;
  // Same matcher the server grades with (shared, math-aware — D-187).
  const pairCorrect = (i: number) => {
    const right = correctPairs?.find((p) => p.left === lefts[i])?.right;
    // leftColor's `!value[i]` guard always runs before this is called, so value[i] is
    // guaranteed a non-empty string here — the `?? ""` fallback is unreachable.
    /* v8 ignore next */
    return pairMatches(right, value[i] ?? "");
  };
  // Colour for left dot i (and its line): null when unconnected.
  const leftColor = (i: number): string | null => {
    if (!value[i]) return null;
    if (correctPairs) return pairCorrect(i) ? theme.palette.success.main : theme.palette.error.main;
    return colorFor(i);
  };
  const dotColor = (d: DotId): string | null =>
    d.col === "L" ? leftColor(d.index) : leftColor(value.findIndex((v) => v === rights[d.index]));

  // Recompute committed connection lines (left dot i → right dot for value[i]).
  const recompute = useCallback(() => {
    // The outer Box that owns this ref always renders unconditionally, so by the
    // time useLayoutEffect/ResizeObserver can call recompute(), the ref is set.
    /* v8 ignore next */
    if (!containerRef.current) return;
    const next: typeof lines = [];
    value.forEach((rv, i) => {
      if (!rv) return;
      const j = rights.indexOf(rv);
      const ld = leftDots.current[i];
      const rd = rightDots.current[j];
      if (j < 0 || !ld || !rd) return;
      const a = center(ld);
      const b = center(rd);
      const expect = correctPairs?.find((p) => p.left === lefts[i])?.right;
      const color = correctPairs
        ? pairMatches(expect, rv)
          ? theme.palette.success.main
          : theme.palette.error.main
        : `hsl(${Math.round((i * 137.508) % 360)}, 68%, 52%)`;
      next.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, key: `${i}-${j}`, color });
    });
    setLines(next);
  }, [value, rights, lefts, correctPairs, theme]);

  useLayoutEffect(() => {
    recompute();
  }, [recompute]);

  useEffect(() => {
    const ro = new ResizeObserver(() => recompute());
    // Same always-set ref as above.
    /* v8 ignore next */
    if (containerRef.current) ro.observe(containerRef.current);
    window.addEventListener("resize", recompute);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", recompute);
    };
  }, [recompute]);

  // One-to-one connect: clear any other left already using this right, then set.
  const connect = (leftIndex: number, rightValue: string) => {
    if (disabled) return;
    const used = rightUsedBy(rightValue);
    if (used >= 0 && used !== leftIndex) onSet(used, "");
    onSet(leftIndex, rightValue);
  };

  const isConnected = (d: DotId) =>
    d.col === "L"
      ? value[d.index] !== "" && value[d.index] != null
      : rightUsedBy(rights[d.index]) >= 0;

  const disconnect = (d: DotId) => {
    if (d.col === "L") onSet(d.index, "");
    else {
      const k = rightUsedBy(rights[d.index]);
      // The only call site guards with isConnected(d), which computes this same
      // rightUsedBy(...) >= 0 predicate immediately before — k < 0 is unreachable here.
      /* v8 ignore next */
      if (k >= 0) onSet(k, "");
    }
  };

  const onDotDown = (col: Side, index: number) => (e: ReactPointerEvent) => {
    if (disabled) return;
    e.preventDefault();
    dragging.current = true;
    dragStart.current = { col, index };
    downPos.current = { x: e.clientX, y: e.clientY };
    // The dot must already be mounted to have received this pointerdown, so its
    // ref entry is always set — the `?? null` fallback is unreachable.
    /* v8 ignore next */
    const el = (col === "L" ? leftDots.current[index] : rightDots.current[index]) ?? null;
    if (el) {
      const c = center(el);
      setDragFrom(c);
      setPointer(c);
    }
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    if (!dragging.current || !containerRef.current) return;
    const c = containerRef.current.getBoundingClientRect();
    setPointer({ x: e.clientX - c.left, y: e.clientY - c.top });
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    if (!dragging.current) return;
    dragging.current = false;
    setPointer(null);
    setDragFrom(null);
    const start = dragStart.current;
    dragStart.current = null;
    // dragStart.current is only ever set together with dragging.current (in
    // onDotDown) and only ever cleared here, right after the `!dragging.current`
    // guard above already returned — start is always non-null at this point.
    /* v8 ignore next */
    if (!start) return;

    const moved =
      !!downPos.current &&
      (Math.abs(e.clientX - downPos.current.x) > 6 || Math.abs(e.clientY - downPos.current.y) > 6);

    const targetEl = (
      document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
    )?.closest("[data-dot]");
    const attr = targetEl?.getAttribute("data-dot");
    const target = attr ? ({ col: attr[0] as Side, index: Number(attr.slice(2)) } as DotId) : null;

    // Drag landed on an opposite-column dot → connect.
    if (target && target.col !== start.col) {
      const li = start.col === "L" ? start.index : target.index;
      const ri = start.col === "R" ? start.index : target.index;
      connect(li, rights[ri]);
      setPending(null);
      return;
    }

    // Tap (no real drag) on the start dot → resolve via tap-to-connect.
    if (!moved && (!target || (target.col === start.col && target.index === start.index))) {
      if (pending && pending.col !== start.col) {
        const li = start.col === "L" ? start.index : pending.index;
        const ri = start.col === "R" ? start.index : pending.index;
        connect(li, rights[ri]);
        setPending(null);
      } else if (isConnected(start)) {
        disconnect(start);
        setPending(null);
      } else {
        setPending(start);
      }
      return;
    }

    setPending(null);
  };

  const dotSx = (d: DotId) => {
    const active = pending?.col === d.col && pending.index === d.index;
    // Pending dot = primary highlight; otherwise the connection's colour.
    const c = active ? theme.palette.primary.main : dotColor(d);
    // MUI's cssVariables theme (D-157) always resolves `theme.vars`; the `|| theme`
    // fallback only matters for a plain (non-cssVariables) theme, which this app
    // never constructs (createBrandTheme always builds with cssVariables: true).
    /* v8 ignore next */
    const themeVars = theme.vars || theme;
    return {
      position: "absolute" as const,
      top: "50%",
      [d.col === "L" ? "right" : "left"]: -7,
      transform: "translateY(-50%)",
      width: 16,
      height: 16,
      borderRadius: "50%",
      border: "2px solid",
      borderColor: c ?? themeVars.palette.divider,
      bgcolor: active ? c : c ? alpha(c, 0.35) : themeVars.palette.background.paper,
      cursor: disabled ? "default" : "pointer",
      touchAction: "none",
      zIndex: 4,
      boxShadow: active
        ? `0 0 0 4px rgba(${themeVars.palette.primary.mainChannel} / 0.18)`
        : "none",
      transition: "all .12s",
      "&:hover": disabled ? {} : { borderColor: "primary.main" },
    };
  };

  /** The accepted answer for row i, or null when the learner got it right. */
  const revealFor = (i: number) => (correctPairs ? wrongLeftReveal(i) : null);

  // ── Dropdown style (D-249) ──────────────────────────────────────────────────
  // One select per left row, each listing the WHOLE right column (distractors
  // included, and answers other rows already picked — duplicates are legal here).
  // Placed after every hook above so hook order stays unconditional.
  if (resolveMatchStyle(style) === "dropdown") {
    return (
      <Stack spacing={1.5} sx={{ mt: 1, width: "100%" }}>
        {lefts.map((left, i) => {
          const expected = revealFor(i);
          const chosen = value[i] ?? "";
          // Colour the row by correctness once graded. `pairMatches` is the same
          // matcher the server grades with (math-aware, D-186/187).
          const graded = correctPairs
            ? pairMatches(correctPairs.find((p) => p.left === left)?.right, chosen)
            : null;
          return (
            <Box
              key={i}
              sx={{
                p: 1.5,
                border: "1px solid",
                borderColor: "divider",
                borderRadius: "var(--lh-radius-sm)",
                bgcolor: "background.paper",
              }}
            >
              <Stack
                direction={{ xs: "column", sm: "row" }}
                spacing={{ xs: 1, sm: 3 }}
                sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}
              >
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography component="div" variant="body2" sx={{ fontWeight: 600 }}>
                    <MathText text={left} />
                  </Typography>
                  {leftsMedia[i] ? <QuizFieldMedia media={leftsMedia[i]!} maxHeight={110} /> : null}
                </Box>
                <ModernTextField
                  select
                  size="small"
                  label={selectLabel}
                  disabled={disabled}
                  // A value the teacher has since removed would make MUI warn about
                  // an out-of-range Select value — fall back to "unanswered".
                  value={rights.includes(chosen) ? chosen : ""}
                  onChange={(e) => onSet(i, e.target.value)}
                  sx={{
                    width: { xs: "100%", sm: 240 },
                    flexShrink: 0,
                    ...(graded === null
                      ? {}
                      : {
                          "& .MuiInputBase-input": {
                            color: graded ? "success.main" : "error.main",
                            fontWeight: 600,
                          },
                        }),
                  }}
                >
                  {rights.map((right, ri) => (
                    <MenuItem key={ri} value={right}>
                      <MathText text={right} />
                    </MenuItem>
                  ))}
                </ModernTextField>
              </Stack>
              {expected ? (
                <Typography
                  data-testid={`matching-reveal-${i}`}
                  variant="caption"
                  component="div"
                  sx={{ color: "success.main", mt: 0.5, textAlign: { sm: "right" } }}
                >
                  <MathText text={expected} />
                </Typography>
              ) : null}
            </Box>
          );
        })}
      </Stack>
    );
  }

  const card = (col: Side, index: number, text: string, media: Media | null) => (
    <Box
      key={`${col}-${index}`}
      sx={{
        position: "relative",
        border: "1px solid",
        borderColor: "divider",
        borderRadius: "var(--lh-radius-sm)",
        bgcolor: "background.paper",
        p: 1.5,
        pr: col === "L" ? 3 : 1.5,
        pl: col === "R" ? 3 : 1.5,
        display: "flex",
        alignItems: "center",
        zIndex: 1,
      }}
    >
      <Box sx={{ minWidth: 0, width: "100%" }}>
        <Typography
          component="div"
          variant="body2"
          sx={{ fontSize: { xs: "0.85rem", sm: "0.95rem" }, lineHeight: 1.5 }}
        >
          <MathText text={text} />
        </Typography>
        {media ? <QuizFieldMedia media={media} maxHeight={110} /> : null}
      </Box>
      <Box
        data-dot={`${col}-${index}`}
        ref={(el: HTMLElement | null) => {
          if (col === "L") leftDots.current[index] = el;
          else rightDots.current[index] = el;
        }}
        onPointerDown={onDotDown(col, index)}
        sx={dotSx({ col, index })}
      />
    </Box>
  );

  return (
    <Box
      ref={containerRef}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      sx={{ position: "relative", mt: 1, touchAction: dragging.current ? "none" : "auto" }}
    >
      {/* Two INDEPENDENT columns: the right column may hold more cards than the
          left one (distractor answers, D-249). They used to share one row loop,
          which silently dropped every answer past the last left-hand row. */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          columnGap: { xs: 5, sm: 8 },
          alignItems: "start",
        }}
      >
        <Stack spacing={1.5}>
          {lefts.map((left, i) => card("L", i, left, leftsMedia[i] ?? null))}
        </Stack>
        <Stack spacing={1.5}>
          {rights.map((right, i) => card("R", i, right, rightsMedia[i] ?? null))}
        </Stack>
      </Box>

      <Box
        component="svg"
        sx={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          pointerEvents: "none",
          overflow: "visible",
          zIndex: 3,
        }}
      >
        {lines.map((l) => (
          <line
            key={l.key}
            x1={l.x1}
            y1={l.y1}
            x2={l.x2}
            y2={l.y2}
            stroke={l.color}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        ))}
        {dragFrom && pointer ? (
          <line
            x1={dragFrom.x}
            y1={dragFrom.y}
            x2={pointer.x}
            y2={pointer.y}
            stroke={theme.palette.primary.main}
            strokeWidth={2.5}
            strokeDasharray="5 5"
            strokeLinecap="round"
          />
        ) : null}
      </Box>

      {/* Review reveal: the accepted right side for every left the learner got
          wrong — mirrors FillBlankAnswerKey's "missed answers" caption. */}
      {correctPairs ? (
        <Stack spacing={0.25} sx={{ mt: 1.5 }}>
          {lefts.map((left, i) => {
            const expect = revealFor(i);
            if (!expect) return null;
            return (
              <Typography
                key={i}
                data-testid={`matching-reveal-${i}`}
                variant="caption"
                component="div"
                sx={{ color: "success.main" }}
              >
                <MathText text={left} /> → <MathText text={expect} />
              </Typography>
            );
          })}
        </Stack>
      ) : null}
    </Box>
  );
}
