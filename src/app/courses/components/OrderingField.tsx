"use client";

import { Box, Stack, Typography, useMediaQuery, useTheme } from "@mui/material";
import { useMemo, useState, type DragEvent } from "react";
import MathText from "@/components/BlockEditor/render/MathText";
import ModernNumberBadge from "@/components/ModernNumberBadge";
import { CheckCircleIcon, GripIcon, XIcon } from "@/components/icons";
import { answerMatches } from "@/lib/math-answer";
import { motion } from "@/styles/brand.config";

/**
 * ORDERING question UI (D-254): a column of numbered slots + a tray of shuffled sentences.
 * The learner drags a sentence into a slot — or taps the sentence then taps the slot (touch
 * friendly, and the primary interaction for long wrapped text). A slot holds exactly ONE
 * sentence; dropping onto an occupied slot swaps the two. Dropping back on the tray
 * un-places a sentence, so nothing is ever stuck.
 *
 * Answer model: `value[i]` is the TEXT sitting in slot `i` ("" = empty). Identifying a
 * sentence by its text is safe because validation forbids two items sharing one
 * (`duplicateItemTexts`) — the same reason grading can compare by text.
 *
 * The tray is shuffled here even though the server already shuffled: the owner-preview path
 * serves the RAW payload (the quiz GET route returns early for an owner at
 * `quiz/route.ts:132`, before the per-type strip), so without this a teacher would preview
 * the answer already in order while a student sees it scrambled — the two-code-paths trap of
 * D-213.
 *
 * Known gap, shared with `ClassificationField`: placing a sentence needs a pointer (drag or
 * tap on a div), so there is no keyboard path. Fixing that belongs to a broader a11y pass
 * across both drag-and-drop types, not here.
 */

type Tr = (key: string, values?: Record<string, string | number>) => string;

/** Fisher–Yates; local because this is display-only shuffling. */
function shuffleArr<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function OrderingField({
  items,
  value,
  disabled = false,
  onChange,
  correctOrdering,
  t,
}: {
  /** The sentences as served (already shuffled server-side); shuffled again here. */
  items: string[];
  /** Wire answer: value[i] = the text placed in slot i ("" = empty slot). */
  value: string[];
  disabled?: boolean;
  onChange: (values: string[]) => void;
  /** Review: the texts in correct order. null/undefined = not graded yet. */
  correctOrdering?: string[] | null;
  t: Tr;
}) {
  const theme = useTheme();
  // MUI's cssVariables theme (D-157) always resolves `theme.vars`; the `|| theme` fallback
  // only matters for a plain theme, which this app never constructs.
  /* v8 ignore next */
  const themeVars = theme.vars || theme;
  const reduce = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [selected, setSelected] = useState<string | null>(null);
  const [overZone, setOverZone] = useState<string | null>(null);

  // Display order for the tray. Must stay stable while the learner drags (every placement
  // changes `value` and re-renders), but must follow the question if this component is ever
  // reused for a different one. Today both callers remount per question — the quiz page keys
  // its list, and the video dialog keys its `Fade` on `activeQ.id` — but relying on that
  // silently would turn a future refactor into "learner sees the previous question's
  // sentences", so the item set is tracked explicitly. Adjusting state during render is
  // React's sanctioned pattern for deriving state from props.
  const itemsKey = items.join("\u0000");
  const [tray, setTray] = useState(() => ({ key: itemsKey, order: shuffleArr(items) }));
  if (tray.key !== itemsKey) setTray({ key: itemsKey, order: shuffleArr(items) });
  const trayOrder = tray.order;

  const graded = !!correctOrdering;
  const interactive = !disabled && !graded;
  const n = items.length;

  // Slot i → the text placed there ("" = empty). Always exactly `n` entries.
  //
  // A value that is no longer one of `items` is treated as empty: QuizRunner persists answers
  // to localStorage, so a teacher editing the sentences after a learner started would
  // otherwise render a deleted sentence sitting in a slot.
  const slots = useMemo(
    () =>
      Array.from({ length: n }, (_, i) => {
        const v = value[i] ?? "";
        return items.includes(v) ? v : "";
      }),
    [value, items, n],
  );
  const trayItems = useMemo(
    () => trayOrder.filter((text) => !slots.includes(text)),
    [trayOrder, slots],
  );

  /** Move `text` into `slotIndex`, or back to the tray when `slotIndex` is null. */
  const place = (text: string, slotIndex: number | null) => {
    if (!interactive) return;
    const next = [...slots];
    const from = next.indexOf(text);
    if (slotIndex == null) {
      if (from >= 0) next[from] = "";
    } else {
      const displaced = next[slotIndex];
      next[slotIndex] = text;
      // Came from another slot ⇒ swap. Came from the tray ⇒ the displaced sentence simply
      // returns to the tray (it is no longer in `slots`, so `trayItems` picks it up).
      if (from >= 0) next[from] = displaced;
    }
    // Avoid spurious parent updates when a tray-bubble click "places" a still-unplaced
    // sentence back onto the tray (identical wire value).
    if (next.every((v, i) => v === slots[i])) return;
    onChange(next);
  };

  const onItemClick = (text: string) => {
    if (!interactive) return;
    setSelected((cur) => (cur === text ? null : text));
  };
  const onZoneClick = (slotIndex: number | null) => {
    if (!interactive || !selected) return;
    place(selected, slotIndex);
    setSelected(null);
  };
  const onDrop = (slotIndex: number | null) => (e: DragEvent) => {
    e.preventDefault();
    setOverZone(null);
    const text = e.dataTransfer.getData("text/plain");
    if (text) {
      place(text, slotIndex);
      setSelected(null);
    }
  };
  const allowDrop = (zone: string) => (e: DragEvent) => {
    if (!interactive) return;
    e.preventDefault();
    setOverZone(zone);
  };

  /** Graded state of slot i — undefined while unanswered or before grading. */
  const slotState = (i: number): "correct" | "wrong" | undefined => {
    if (!graded || slots[i] === "") return undefined;
    // Same matcher the server grades with, so colouring can never disagree (D-186).
    return answerMatches(correctOrdering?.[i] ?? "", slots[i]) ? "correct" : "wrong";
  };

  // Review reveal (D-216): the sentence that belongs in every slot the learner did not get
  // right — including a slot left empty. Mirrors ClassificationField's wrongCardReveals.
  const wrongSlotReveals = useMemo(() => {
    if (!graded) return [];
    return items
      .map((_, i) => {
        const expected = correctOrdering?.[i];
        if (!expected) return null;
        if (slots[i] !== "" && answerMatches(expected, slots[i])) return null;
        return { index: i, expected };
      })
      .filter((x): x is { index: number; expected: string } => x !== null);
  }, [graded, items, correctOrdering, slots]);

  const inviting = interactive && !!selected;

  /** One sentence chip — in a slot or in the tray. */
  const renderSentence = (text: string, state?: "correct" | "wrong") => {
    // Gate on `interactive` so a leftover tap-selection does not keep its ring after grading.
    const isSel = interactive && selected === text;
    const edge =
      state === "correct"
        ? theme.palette.success.main
        : state === "wrong"
          ? theme.palette.error.main
          : isSel
            ? theme.palette.primary.main
            : theme.palette.divider;
    const tint =
      state === "correct"
        ? `rgba(${themeVars.palette.success.mainChannel} / 0.1)`
        : state === "wrong"
          ? `rgba(${themeVars.palette.error.mainChannel} / 0.1)`
          : "background.paper";
    return (
      <Box
        draggable={interactive}
        onDragStart={(e: DragEvent) => e.dataTransfer.setData("text/plain", text)}
        onClick={(e) => {
          // Sentence chips sit inside slot/tray drop zones. Without stopPropagation a
          // tap-to-select (or tap-to-deselect) also fires the zone's onClick and races
          // the selection — deselect-then-place-on-tray, or re-place into the same slot.
          e.stopPropagation();
          onItemClick(text);
        }}
        sx={{
          display: "flex",
          alignItems: "flex-start",
          gap: 1,
          px: 1.25,
          py: 1,
          width: "100%",
          height: "100%",
          border: "1.5px solid",
          borderColor: edge,
          borderRadius: "var(--lh-radius-sm)",
          bgcolor: tint,
          fontSize: { xs: "0.9rem", sm: "0.95rem" },
          lineHeight: 1.5,
          wordBreak: "break-word",
          cursor: interactive ? "grab" : "default",
          userSelect: "none",
          boxShadow: isSel
            ? `0 0 0 2px ${theme.palette.primary.main}, ${theme.shadows[4]}`
            : "none",
          transform: isSel && !reduce ? "translateY(-2px)" : "none",
          transition: `transform ${motion.fast} ${motion.ease}, box-shadow ${motion.fast} ${motion.ease}, border-color ${motion.fast} ${motion.ease}, background-color ${motion.fast} ${motion.ease}`,
          ...(interactive && {
            "&:hover": {
              borderColor: theme.palette.primary.light,
              boxShadow: theme.shadows[3],
            },
            "&:active": { cursor: "grabbing" },
          }),
        }}
      >
        {interactive ? (
          <GripIcon size={16} sx={{ mt: 0.25, color: "text.disabled", flexShrink: 0 }} />
        ) : null}
        <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
          <MathText text={text} />
        </Box>
        {state === "correct" ? (
          <CheckCircleIcon size={16} sx={{ mt: 0.25, color: "success.main", flexShrink: 0 }} />
        ) : state === "wrong" ? (
          <XIcon size={16} sx={{ mt: 0.25, color: "error.main", flexShrink: 0 }} />
        ) : null}
      </Box>
    );
  };

  return (
    <Box sx={{ mt: 1 }}>
      {interactive ? (
        <Typography variant="caption" sx={{ display: "block", mb: 1, color: "text.secondary" }}>
          {t("courses.quiz.orderingTapHint")}
        </Typography>
      ) : null}

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
          gap: 2,
          alignItems: "stretch",
        }}
      >
        {/* Slots. Left column on sm+, below the tray on xs (see the tray's `order`). */}
        <Box sx={{ order: 0, display: "flex", flexDirection: "column", height: "100%" }}>
          <Typography
            variant="caption"
            sx={{
              display: "block",
              mb: 0.75,
              fontWeight: 700,
              color: "text.secondary",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            {t("courses.quiz.orderingSlotsLabel")}
          </Typography>
          <Box
            sx={{
              p: 1.25,
              flex: 1,
              display: "flex",
              flexDirection: "column",
              gap: 1,
              border: "1.5px dashed",
              borderColor: "divider",
              borderRadius: "var(--lh-radius-md)",
              bgcolor: "background.default",
            }}
          >
            {slots.map((text, i) => {
              const state = slotState(i);
              const active = overZone === `slot-${i}`;
              return (
                <Stack
                  key={i}
                  direction="row"
                  sx={{ alignItems: "center", gap: 1, flex: 1 }}
                  onClick={() => onZoneClick(i)}
                  onDrop={onDrop(i)}
                  onDragOver={allowDrop(`slot-${i}`)}
                  onDragLeave={() => setOverZone(null)}
                >
                  <ModernNumberBadge n={i + 1} sx={{ flexShrink: 0 }} />
                  {text === "" ? (
                    <Box
                      sx={{
                        flex: 1,
                        minWidth: 0,
                        minHeight: 52,
                        height: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        px: 1.25,
                        py: 1,
                        border: "1.5px dashed",
                        borderColor: active
                          ? "primary.main"
                          : inviting
                            ? "primary.light"
                            : graded
                              ? "error.main"
                              : "divider",
                        borderRadius: "var(--lh-radius-sm)",
                        bgcolor: active ? "action.hover" : "background.paper",
                        cursor: inviting ? "pointer" : "default",
                        transition: `border-color ${motion.base} ${motion.ease}, background-color ${motion.base} ${motion.ease}`,
                      }}
                    >
                      {interactive ? (
                        <Typography
                          variant="caption"
                          sx={{
                            color: selected ? "primary.main" : "text.disabled",
                            fontWeight: selected ? 600 : 400,
                          }}
                        >
                          {t(
                            selected
                              ? "courses.quiz.orderingSlotEmptyTap"
                              : "courses.quiz.orderingSlotEmpty",
                          )}
                        </Typography>
                      ) : null}
                    </Box>
                  ) : (
                    <Box sx={{ flex: 1, minWidth: 0, height: "100%", display: "flex" }}>
                      {renderSentence(text, state)}
                    </Box>
                  )}
                </Stack>
              );
            })}
          </Box>
        </Box>

        {/* Tray of unplaced sentences. Also a drop target that un-places, so a sentence
            dropped in the wrong slot is never stuck there. */}
        <Box
          sx={{
            order: { xs: -1, sm: 0 },
            display: "flex",
            flexDirection: "column",
            height: "100%",
          }}
        >
          <Typography
            variant="caption"
            sx={{
              display: "block",
              mb: 0.75,
              fontWeight: 700,
              color: "text.secondary",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            {t("courses.quiz.orderingTrayLabel")}
          </Typography>
          <Box
            onClick={() => onZoneClick(null)}
            onDrop={onDrop(null)}
            onDragOver={allowDrop("__tray__")}
            onDragLeave={() => setOverZone(null)}
            sx={{
              p: 1.25,
              minHeight: 60,
              flex: 1,
              display: "flex",
              flexDirection: "column",
              justifyContent: "flex-start",
              gap: 1,
              border: "1.5px dashed",
              borderColor:
                overZone === "__tray__" ? "primary.main" : inviting ? "primary.light" : "divider",
              borderRadius: "var(--lh-radius-md)",
              bgcolor: overZone === "__tray__" ? "action.hover" : "background.default",
              cursor: inviting ? "pointer" : "default",
              transition: `border-color ${motion.base} ${motion.ease}, background-color ${motion.base} ${motion.ease}`,
            }}
          >
            {trayItems.length ? (
              trayItems.map((text) => (
                <Box key={text} sx={{ width: "100%" }}>
                  {renderSentence(text)}
                </Box>
              ))
            ) : (
              <Typography
                variant="caption"
                sx={{ color: "text.disabled", px: 1, py: 1, alignSelf: "center" }}
              >
                {t("courses.quiz.orderingTrayEmpty")}
              </Typography>
            )}
          </Box>
        </Box>
      </Box>

      {/* Review reveal: the sentence that belongs in each slot the learner missed. */}
      {wrongSlotReveals.length ? (
        <Stack spacing={0.25} sx={{ mt: 1.5 }}>
          {wrongSlotReveals.map(({ index, expected }) => (
            <Typography
              key={index}
              data-testid={`ordering-reveal-${index}`}
              variant="caption"
              component="div"
              sx={{ color: "success.main" }}
            >
              {index + 1}. <MathText text={expected} />
            </Typography>
          ))}
        </Stack>
      ) : null}
    </Box>
  );
}
