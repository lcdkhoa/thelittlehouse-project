"use client";

import { Box } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import type { MathfieldElement } from "mathlive";

/**
 * The learner's math input for a FILL_BLANK blank whose answer key is a formula
 * (D-183). A MathLive mathfield: typing `^`, `/`, `\sqrt` renders real notation,
 * and touch users get MathLive's virtual keyboard.
 *
 * Wire shape: the stored answer is the LaTeX wrapped as `$…$` — the same inline
 * convention every other quiz text field uses — so the review overlay renders it
 * through `MathText` and grading normalizes it via `answerMatches` (both sides
 * strip the delimiters anyway).
 *
 * Degrades to a plain text input until MathLive has loaded, and stays there if it
 * fails to load — a blank the learner cannot type into would be far worse than a
 * blank they must type LaTeX into by hand.
 */

// MathfieldElement statics are global; configure them once.
let mathliveConfigured = false;

/** Stored (`$x^2$`) → raw LaTeX (`x^2`) for the mathfield. */
function toLatex(stored: string): string {
  return stored.replace(/\$/g, "").trim();
}

/** Raw LaTeX (`x^2`) → stored (`$x^2$`); empty stays empty. */
function toStored(latex: string): string {
  const l = latex.trim();
  return l === "" ? "" : `$${l}$`;
}

export default function MathAnswerField({
  value,
  onChange,
  disabled = false,
  state,
  ariaLabel,
  minWidth = 120,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  /** Post-submit colouring, matching the plain-text blanks. */
  state?: "correct" | "wrong";
  ariaLabel: string;
  minWidth?: number;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const fieldRef = useRef<MathfieldElement | null>(null);
  // The `input` listener is bound once, so read the live callback through a ref.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { MathfieldElement } = await import("mathlive");
        if (!mathliveConfigured) {
          MathfieldElement.fontsDirectory = "/mathlive-fonts";
          MathfieldElement.soundsDirectory = null;
          mathliveConfigured = true;
        }
        if (cancelled || !hostRef.current || fieldRef.current) return;

        const mf = new MathfieldElement();
        mf.value = toLatex(value);
        mf.setAttribute("aria-label", ariaLabel);
        mf.style.fontSize = "1.05rem";
        mf.style.minWidth = `${minWidth}px`;
        mf.style.padding = "2px 6px";
        mf.style.border = "none";
        mf.style.outline = "none";
        mf.style.background = "transparent";
        mf.addEventListener("input", () => {
          if (fieldRef.current) onChangeRef.current(toStored(fieldRef.current.value));
        });

        hostRef.current.appendChild(mf);
        fieldRef.current = mf;
        setReady(true);
      } catch (err) {
        // Keep the plain-text fallback in place.
        console.error("Failed to load mathlive:", err);
      }
    })();
    return () => {
      cancelled = true;
      fieldRef.current?.remove();
      fieldRef.current = null;
    };
    // Mount once: `value` is synced by the effect below, `onChange` through the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Follow external resets (e.g. a retry clearing the attempt).
  useEffect(() => {
    const mf = fieldRef.current;
    if (!mf) return;
    const next = toLatex(value);
    if (mf.value !== next) mf.value = next;
  }, [value, ready]);

  // After submit the whole quiz goes read-only.
  useEffect(() => {
    const mf = fieldRef.current;
    if (mf) mf.readOnly = disabled;
  }, [disabled, ready]);

  const borderColor =
    state === "correct" ? "success.main" : state === "wrong" ? "error.main" : "primary.main";

  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        mx: 0.5,
        borderBottom: "2px solid",
        borderColor,
        "&:focus-within": { borderColor: state ? borderColor : "primary.dark" },
        // MathLive paints its own selection/caret; keep the box out of its way.
        "& math-field": { display: "inline-block" },
        "& math-field::part(virtual-keyboard-toggle)": { display: disabled ? "none" : undefined },
      }}
    >
      <Box ref={hostRef} component="span" sx={{ display: ready ? "inline-flex" : "none" }} />
      {!ready ? (
        <Box
          component="input"
          type="text"
          value={toLatex(value)}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(toStored(e.target.value))}
          sx={{
            font: "inherit",
            minWidth: `${minWidth}px`,
            border: "none",
            outline: "none",
            bgcolor: "transparent",
            color: "text.primary",
            WebkitTextFillColor: "currentColor",
            px: 0.5,
          }}
        />
      ) : null}
    </Box>
  );
}
