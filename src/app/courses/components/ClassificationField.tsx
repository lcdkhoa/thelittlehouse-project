"use client";

import { Box, Stack, Typography, useMediaQuery, useTheme } from "@mui/material";
import { useMemo, useState, type DragEvent } from "react";
import QuizFieldMedia from "@/components/quiz/QuizFieldMedia";
import MathText from "@/components/BlockEditor/render/MathText";
import { CheckCircleIcon, XIcon } from "@/components/icons";
import { motion } from "@/styles/brand.config";
import {
  encodeClassificationPlacement,
  parseClassificationAnswers,
  type MediaKind,
} from "@/lib/classification-question";

/**
 * CLASSIFICATION question UI (D-175): a tray of unsorted cards + a set of labelled
 * "baskets" (category bins). The learner drags a card into a basket — or taps a
 * card then taps a basket (touch friendly). A basket holds many cards and shows a
 * live count; the interaction is the signature — cards lift when picked up and the
 * drop-target basket highlights. After grading, each placed card self-marks, and
 * every card the learner got wrong (or left unplaced) reveals its correct
 * category (D-213 follow-up).
 *
 * Answer model: `value` is the wire array — one JSON placement {"card","cat"} per
 * placed card (unplaced cards omitted).
 */

type PublicCard = {
  id: string;
  text?: string;
  mediaUrl?: string | null;
  mediaKind?: MediaKind | null;
};
type Category = { id: string; label: string };
type Tr = (key: string, values?: Record<string, string | number>) => string;

export default function ClassificationField({
  categories,
  cards,
  value,
  disabled = false,
  onChange,
  correctCards,
  t,
}: {
  categories: Category[];
  cards: PublicCard[];
  value: string[];
  disabled?: boolean;
  onChange: (values: string[]) => void;
  /** Review: each card's correct category (answer key). null = not graded yet. */
  correctCards?: { id: string; categoryId: string }[] | null;
  t: Tr;
}) {
  const theme = useTheme();
  // MUI's cssVariables theme (D-157) always resolves `theme.vars`; the `|| theme`
  // fallback only matters for a plain (non-cssVariables) theme, which this app
  // never constructs (createBrandTheme always builds with cssVariables: true).
  /* v8 ignore next */
  const themeVars = theme.vars || theme;
  const reduce = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [selected, setSelected] = useState<string | null>(null);
  const [overZone, setOverZone] = useState<string | null>(null);

  // cardId → chosen categoryId (parsed from the wire answers).
  const placement = useMemo(() => parseClassificationAnswers(value), [value]);
  const correctFor = useMemo(() => {
    const m = new Map<string, string>();
    (correctCards ?? []).forEach((c) => m.set(c.id, c.categoryId));
    return m;
  }, [correctCards]);
  const graded = !!correctCards;
  const interactive = !disabled && !graded;

  // Review reveal (owner directive, D-213 follow-up): every card the learner did
  // NOT place in its correct category — including a card left unplaced — paired
  // with the category it actually belongs to. Mirrors FillBlankAnswerKey's
  // "missed answers" caption (also inclusive of an empty/missing answer).
  const wrongCardReveals = useMemo(() => {
    if (!graded) return [];
    return cards
      .map((card) => {
        const correct = correctFor.get(card.id);
        if (!correct || placement.get(card.id) === correct) return null;
        const cat = categories.find((c) => c.id === correct);
        return cat ? { card, cat } : null;
      })
      .filter((x): x is { card: PublicCard; cat: Category } => x !== null);
  }, [graded, cards, correctFor, placement, categories]);

  const emit = (next: Map<string, string>) => {
    const out: string[] = [];
    next.forEach((cat, card) => out.push(encodeClassificationPlacement(card, cat)));
    onChange(out);
  };

  const place = (cardId: string, categoryId: string | null) => {
    if (disabled) return;
    const next = new Map(placement);
    if (categoryId == null) next.delete(cardId);
    else next.set(cardId, categoryId);
    emit(next);
  };

  const onCardClick = (cardId: string) => {
    if (!interactive) return;
    setSelected((cur) => (cur === cardId ? null : cardId));
  };
  const onZoneClick = (categoryId: string | null) => {
    if (!interactive || !selected) return;
    place(selected, categoryId);
    setSelected(null);
  };

  const onDrop = (categoryId: string | null) => (e: DragEvent) => {
    e.preventDefault();
    setOverZone(null);
    const cardId = e.dataTransfer.getData("text/plain");
    if (cardId) {
      place(cardId, categoryId);
      setSelected(null);
    }
  };
  const allowDrop = (zone: string) => (e: DragEvent) => {
    if (!interactive) return;
    e.preventDefault();
    setOverZone(zone);
  };

  const cardState = (cardId: string): "correct" | "wrong" | undefined => {
    if (!graded) return undefined;
    const chosen = placement.get(cardId);
    if (chosen == null) return undefined;
    return correctFor.get(cardId) === chosen ? "correct" : "wrong";
  };

  // Per-basket tally (graded only): among cards currently sitting in this
  // basket, how many actually belong there — lets a learner spot which
  // basket has a mistake without scanning every card individually.
  const basketStats = (categoryId: string, binCards: PublicCard[]) => {
    if (!graded) return null;
    let correct = 0;
    binCards.forEach((c) => {
      if (correctFor.get(c.id) === categoryId) correct += 1;
    });
    return { correct, wrong: binCards.length - correct, total: binCards.length };
  };

  // Small pill showing how many cards sit in a basket / tray.
  const countChip = (n: number, muted = false) => (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        minWidth: 22,
        height: 20,
        px: 0.75,
        borderRadius: "var(--lh-radius-pill)",
        fontSize: "0.72rem",
        fontWeight: 700,
        lineHeight: 1,
        color: muted ? "text.secondary" : "primary.dark",
        bgcolor: muted ? "action.hover" : "primary.50",
      }}
    >
      {n}
    </Box>
  );

  const renderCard = (card: PublicCard) => {
    const state = cardState(card.id);
    const isSel = selected === card.id;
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
        key={card.id}
        component="span"
        draggable={interactive}
        onDragStart={(e: DragEvent) => e.dataTransfer.setData("text/plain", card.id)}
        onClick={() => onCardClick(card.id)}
        sx={{
          display: "inline-flex",
          alignItems: "center",
          gap: 0.5,
          m: 0.5,
          px: 1.25,
          py: 0.75,
          minHeight: 40,
          maxWidth: "100%",
          whiteSpace: "normal",
          wordBreak: "break-word",
          textAlign: "left",
          border: "1.5px solid",
          borderColor: edge,
          borderRadius: "var(--lh-radius-sm)",
          bgcolor: tint,
          fontWeight: 600,
          fontSize: { xs: "0.9rem", sm: "1rem" },
          cursor: interactive ? "grab" : "default",
          userSelect: "none",
          // Picked-up (tap-selected) chips lift and wear a ring.
          boxShadow: isSel
            ? `0 0 0 2px ${theme.palette.primary.main}, ${theme.shadows[4]}`
            : "none",
          transform: isSel && !reduce ? "translateY(-2px)" : "none",
          transition: `transform ${motion.fast} ${motion.ease}, box-shadow ${motion.fast} ${motion.ease}, border-color ${motion.fast} ${motion.ease}, background-color ${motion.fast} ${motion.ease}`,
          ...(interactive && {
            "&:hover": {
              // This whole block only applies when interactive, and interactive
              // implies !graded (see cardState) — so `state` is always undefined
              // here; hover always falls back to the plain primary highlight.
              borderColor: theme.palette.primary.light,
              boxShadow: theme.shadows[3],
              transform: reduce ? "none" : "translateY(-1px)",
            },
            "&:active": { cursor: "grabbing", transform: reduce ? "none" : "scale(1.02)" },
          }),
        }}
      >
        {card.text ? (
          <Box component="span" sx={{ minWidth: 0, wordBreak: "break-word" }}>
            <MathText text={card.text} />
          </Box>
        ) : null}
        {card.mediaUrl ? (
          <QuizFieldMedia
            media={{ mediaUrl: card.mediaUrl, mediaKind: card.mediaKind }}
            maxHeight={72}
          />
        ) : null}
        {state === "correct" ? (
          <CheckCircleIcon size={15} sx={{ color: "success.main" }} />
        ) : state === "wrong" ? (
          <XIcon size={15} sx={{ color: "error.main" }} />
        ) : null}
      </Box>
    );
  };

  const trayCards = cards.filter((c) => !placement.has(c.id));
  const trayActive = overZone === "__tray__";
  // Tap-to-place is the primary interaction (drag is a bonus, and awkward for long
  // wrapped chips). While a chip is tap-selected, the baskets + tray advertise
  // themselves as tap targets.
  const inviting = interactive && !!selected;

  return (
    <Box sx={{ mt: 1 }}>
      {interactive ? (
        <Typography variant="caption" sx={{ display: "block", mb: 1, color: "text.secondary" }}>
          {t("courses.quiz.classifyTapHint")}
        </Typography>
      ) : null}

      {/* Tray of unsorted cards. */}
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.75, mb: 0.75 }}>
        <Typography
          variant="caption"
          sx={{
            fontWeight: 700,
            color: "text.secondary",
            textTransform: "uppercase",
            letterSpacing: "0.04em",
          }}
        >
          {t("courses.quiz.classifyUnsorted")}
        </Typography>
        {countChip(trayCards.length, true)}
      </Stack>
      <Box
        onClick={() => onZoneClick(null)}
        onDrop={onDrop(null)}
        onDragOver={allowDrop("__tray__")}
        onDragLeave={() => setOverZone(null)}
        sx={{
          minHeight: 60,
          p: 1,
          mb: 2,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          border: "1.5px dashed",
          borderColor: trayActive ? "primary.main" : inviting ? "primary.light" : "divider",
          borderRadius: "var(--lh-radius-md)",
          bgcolor: trayActive ? "action.hover" : "background.default",
          cursor: inviting ? "pointer" : "default",
          transition: `border-color ${motion.base} ${motion.ease}, background-color ${motion.base} ${motion.ease}`,
        }}
      >
        {trayCards.length ? (
          trayCards.map(renderCard)
        ) : (
          <Typography variant="caption" sx={{ color: "text.disabled", px: 1 }}>
            {t("courses.quiz.classifyTrayEmpty")}
          </Typography>
        )}
      </Box>

      {/* Baskets. ≤3 categories sit in even columns; ≥4 stack full-width
          (avoids a ragged "3 on top, 1 below" wrap). Mobile always stacks. */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            sm: categories.length >= 4 ? "1fr" : `repeat(${categories.length}, minmax(0, 1fr))`,
          },
          gap: 1.5,
        }}
      >
        {categories.map((cat) => {
          const binCards = cards.filter((c) => placement.get(c.id) === cat.id);
          const active = overZone === cat.id;
          const stats = basketStats(cat.id, binCards);
          const edge = stats
            ? stats.wrong > 0
              ? theme.palette.error.main
              : stats.total > 0
                ? theme.palette.success.main
                : theme.palette.divider
            : active
              ? theme.palette.primary.main
              : inviting
                ? theme.palette.primary.light
                : theme.palette.divider;
          const tint = stats
            ? stats.wrong > 0
              ? `rgba(${themeVars.palette.error.mainChannel} / 0.06)`
              : stats.total > 0
                ? `rgba(${themeVars.palette.success.mainChannel} / 0.06)`
                : "background.paper"
            : active
              ? "action.hover"
              : inviting
                ? "primary.50"
                : "background.paper";
          return (
            <Box
              key={cat.id}
              onClick={() => onZoneClick(cat.id)}
              onDrop={onDrop(cat.id)}
              onDragOver={allowDrop(cat.id)}
              onDragLeave={() => setOverZone(null)}
              sx={{
                p: 1.5,
                minHeight: 96,
                border: "1.5px solid",
                borderColor: edge,
                borderRadius: "var(--lh-radius-lg)",
                bgcolor: tint,
                boxShadow: active ? theme.shadows[2] : "none",
                cursor: inviting ? "pointer" : "default",
                transition: `border-color ${motion.base} ${motion.ease}, background-color ${motion.base} ${motion.ease}, box-shadow ${motion.base} ${motion.ease}`,
              }}
            >
              <Stack direction="row" sx={{ alignItems: "center", gap: 0.75, mb: 1 }}>
                <Typography
                  component="div"
                  variant="subtitle2"
                  sx={{
                    fontWeight: 700,
                    lineHeight: 1.3,
                    flex: 1,
                    minWidth: 0,
                    wordBreak: "break-word",
                  }}
                >
                  <MathText text={cat.label} />
                </Typography>
                {stats && stats.total > 0 ? (
                  <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                    {stats.wrong > 0 ? (
                      <XIcon size={14} sx={{ color: "error.main" }} />
                    ) : (
                      <CheckCircleIcon size={14} sx={{ color: "success.main" }} />
                    )}
                    <Typography
                      variant="caption"
                      sx={{
                        fontWeight: 700,
                        color: stats.wrong > 0 ? "error.main" : "success.main",
                      }}
                    >
                      {t("courses.quiz.classifyBasketScore", {
                        correct: stats.correct,
                        total: stats.total,
                      })}
                    </Typography>
                  </Stack>
                ) : binCards.length ? (
                  countChip(binCards.length)
                ) : null}
              </Stack>
              <Box
                sx={{
                  display: "flex",
                  flexWrap: "wrap",
                  minHeight: 48,
                  alignItems: binCards.length ? "flex-start" : "center",
                  justifyContent: binCards.length ? "flex-start" : "center",
                }}
              >
                {binCards.length ? (
                  binCards.map(renderCard)
                ) : interactive ? (
                  <Typography
                    variant="caption"
                    sx={{
                      color: selected ? "primary.main" : "text.disabled",
                      fontWeight: selected ? 600 : 400,
                    }}
                  >
                    {t(
                      selected
                        ? "courses.quiz.classifyDropHintTap"
                        : "courses.quiz.classifyDropHint",
                    )}
                  </Typography>
                ) : null}
              </Box>
            </Box>
          );
        })}
      </Box>

      {/* Review reveal: every card's correct category, for cards the learner
          placed wrong (or never placed) — mirrors FillBlankAnswerKey. */}
      {wrongCardReveals.length ? (
        <Stack spacing={0.25} sx={{ mt: 1.5 }}>
          {wrongCardReveals.map(({ card, cat }) => (
            <Typography
              key={card.id}
              data-testid={`classification-reveal-${card.id}`}
              variant="caption"
              component="div"
              sx={{ color: "success.main" }}
            >
              {card.text ? <MathText text={card.text} /> : null} → <MathText text={cat.label} />
            </Typography>
          ))}
        </Stack>
      ) : null}
    </Box>
  );
}
