"use client";

import { Button, Stack, Box } from "@mui/material";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useState, useEffect } from "react";
import { useBrand } from "@/brands/BrandContext";
import { CheckCircleIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import { AUTH } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { readApiError } from "@/lib/api-fetch";
import { serverErrorText } from "@/lib/resolve-field-error";

/**
 * Per-lesson actions for the player: enroll, mark-complete, and login prompt.
 * All hit the gated APIs then refresh the server-rendered player.
 *
 * Error reporting is toast-ONLY, tier 2 and tier 3 alike (D-323). This is the
 * degenerate case of the 3-tier model: the component is a pair of buttons in the
 * pinned footer (D-244), with no form and nowhere to hang a banner without
 * shoving the player content around. Before D-323 there was no reporting at
 * all — `enroll` never checked `res.ok`, and `markComplete` un-flipped the
 * checkmark in silence.
 */
export default function LessonActions({
  courseId,
  lessonId,
  enrolled,
  completed,
  isAuthenticated,
  preview,
  isGuest = false,
  onGuestComplete,
  completionRule = "MANUAL",
  completionEnforced = true,
  criteriaMet = true,
  autoComplete = false,
}: {
  courseId: string;
  lessonId: string;
  enrolled: boolean;
  completed: boolean;
  isAuthenticated: boolean;
  preview: boolean;
  /** Guest mode (D-233): mark-complete is local (localStorage), never persisted. */
  isGuest?: boolean;
  onGuestComplete?: () => void;
  /** How this lesson completes (see COMPLETION_RULES). */
  completionRule?: string;
  /** Whether the rule blocks manual completion until met (bắt buộc). */
  completionEnforced?: boolean;
  /** Whether the rule's criteria has been satisfied (watched/scrolled/dwelled). */
  criteriaMet?: boolean;
  /** Completion is handled by the content itself (quiz pass) — hide the button. */
  autoComplete?: boolean;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const { ramps } = useBrand();
  const [pending, setPending] = useState<null | "enroll" | "complete">(null);
  // In preview, completion is shown locally only — never persisted.
  const [previewCompleted, setPreviewCompleted] = useState(false);
  // Optimistic completion: holds the lessonId we just marked done so the button
  // flips immediately and stays flipped while router.refresh() (fire-and-forget)
  // re-renders the server tree. Tagging by lessonId means it auto-clears when the
  // learner navigates to another lesson — no flicker back to "mark complete".
  const [optimisticDoneId, setOptimisticDoneId] = useState<string | null>(null);
  const [justCompleted, setJustCompleted] = useState(false);

  useEffect(() => {
    setJustCompleted(false);
    setPreviewCompleted(false);
  }, [lessonId]);

  // A guest is unauthenticated but should still get a working (local) mark-complete
  // button — so only show the "sign in to track" prompt for a plain anonymous
  // viewer, not a guest (D-233).
  if (!isAuthenticated && !isGuest) {
    return (
      <ModernButton component={Link} href={AUTH.routes.signIn} buttonVariant="secondary">
        {t("courses.actions.signInToTrack")}
      </ModernButton>
    );
  }

  /** Toast the server's reason, keeping user-facing prose (AuthError etc.) intact. */
  const reportFailure = async (res: Response, fallback: string) => {
    const parsed = await readApiError(res);
    snackbar.error(serverErrorText(t, parsed.error, fallback));
  };

  const enroll = async () => {
    setPending("enroll");
    try {
      const res = await fetch(`/api/courses/${courseId}/enroll`, { method: "POST" });
      if (!res.ok) {
        // Refreshing here would repaint the identical page and read as "nothing
        // happened" — the one thing the learner must not conclude.
        await reportFailure(res, t("courses.actions.enrollFailed"));
        return;
      }
      router.refresh();
    } catch {
      snackbar.error(t("errors.network"));
    } finally {
      setPending(null);
    }
  };

  const markComplete = async () => {
    // Preview OR guest: toggle the checkmark locally without touching the server.
    // A guest also records completion in localStorage via onGuestComplete (D-233).
    if (preview || isGuest) {
      if (isGuest) onGuestComplete?.();
      setPreviewCompleted(true);
      setJustCompleted(true);
      return;
    }
    setPending("complete");
    // Optimistically flip now; keep it flipped through the async refresh.
    setOptimisticDoneId(lessonId);
    setJustCompleted(true);
    try {
      const res = await fetch(`/api/lessons/${lessonId}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED" }),
      });
      if (!res.ok) {
        // Roll back the optimistic flip on a failed write — and SAY SO. The
        // rollback alone is indistinguishable from a glitch (D-323).
        setOptimisticDoneId(null);
        setJustCompleted(false);
        await reportFailure(res, t("courses.actions.completeFailed"));
        return;
      }
      router.refresh();
    } catch {
      setOptimisticDoneId(null);
      setJustCompleted(false);
      snackbar.error(t("errors.network"));
    } finally {
      setPending(null);
    }
  };

  const isCompleted = completed || previewCompleted || optimisticDoneId === lessonId;
  // When the rule is enforced and its criteria isn't met yet, block the manual
  // button (the learner must watch/scroll/dwell first). Soft rules never block.
  const locked = completionEnforced && completionRule !== "MANUAL" && !criteriaMet && !isCompleted;

  // A guest can't enroll (no account) — never show the enroll button for them.
  const enrollBtn =
    !enrolled && !preview && !isGuest ? (
      <ModernButton
        buttonVariant="secondary"
        onClick={enroll}
        disabled={pending !== null}
        loading={pending === "enroll"}
        loadingPosition="start"
      >
        {pending === "enroll" ? t("courses.actions.enrolling") : t("courses.actions.enroll")}
      </ModernButton>
    ) : null;

  // Quiz lessons complete by passing — no manual mark-complete button.
  // Unenrolled viewers only get the Enroll button: progress writes now require
  // an existing enrollment server-side (D-151), so mark-complete would 403. A
  // guest is unenrolled by design but still gets the local mark-complete button.
  if ((autoComplete || (!enrolled && !preview && !isGuest)) && !isCompleted) {
    return enrollBtn ? (
      <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", alignItems: "center", gap: 1 }}>
        {enrollBtn}
      </Stack>
    ) : null;
  }

  // Now that mark-complete lives in the pinned footer (D-244), a lesson whose
  // completion criteria isn't met yet shows NO button — it appears only once the
  // learner is eligible, and stays on permanently once completed.
  // HEADS-UP (D-276): the top-of-page requirement banner that used to explain
  // this "not yet" state is gone for every type. Nothing now tells the learner
  // why the button is missing — by owner's decision, that explanation is the
  // teacher's to write in the lesson instructions body. VIDEO/AUDIO/ASSIGNMENT/
  // DISCUSSION have such a body; READING does not (its body IS the reading), so
  // an enforced SCROLL_END/MIN_TIME reading is the one case left with no channel
  // for the explanation. Revisit if learners report confusion there.
  if (locked) return null;

  return (
    <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", alignItems: "center", gap: 1 }}>
      {enrollBtn}
      {/* NO spinner here on purpose (D-347/D5): mark-complete is OPTIMISTIC —
          `setOptimisticDoneId` flips the button to "Completed" (with the confetti
          burst) in the same batch as `setPending`, so the learner already has
          instant feedback and the `pending === "complete"` label branch below is
          unreachable. Same reasoning that excluded MyNotesList. */}
      <Button
        onClick={markComplete}
        disabled={pending !== null}
        startIcon={
          <Box
            key={isCompleted ? "completed" : "pending"}
            sx={{
              display: "flex",
              alignItems: "center",
              animation:
                isCompleted && justCompleted
                  ? "iconSuccess 0.5s cubic-bezier(0.175, 0.885, 0.32, 1.275) both"
                  : "none",
            }}
          >
            <CheckCircleIcon size={20} />
          </Box>
        }
        sx={{
          position: "relative",
          overflow: "visible",
          borderRadius: "var(--lh-radius-sm)",
          textTransform: "none",
          fontWeight: 700,
          px: 3,
          py: 1,
          transition: "all 0.5s cubic-bezier(0.4, 0, 0.2, 1)",

          // Keyframe definitions
          "@keyframes iconSuccess": {
            "0%": {
              transform: "scale(0.5) rotate(-45deg)",
              opacity: 0,
            },
            "50%": {
              transform: "scale(1.2) rotate(10deg)",
            },
            "100%": {
              transform: "scale(1) rotate(0)",
              opacity: 1,
            },
          },
          "@keyframes fadeInUp": {
            "0%": {
              opacity: 0,
              transform: "translateY(4px)",
            },
            "100%": {
              opacity: 1,
              transform: "translateY(0)",
            },
          },

          // Non-completed state
          ...(!isCompleted && {
            bgcolor: "primary.main",
            color: "primary.contrastText",
            border: "1px solid",
            borderColor: "primary.main",
            "&:hover": {
              bgcolor: "primary.dark",
              borderColor: "primary.dark",
            },
          }),

          // Completed state
          ...(isCompleted && {
            bgcolor: "transparent",
            color: "success.main",
            border: "1px solid",
            borderColor: "success.main",
            pointerEvents: "none", // Prevent clicks on completed
            boxShadow: "none",
          }),

          // Disabled/locked states
          "&.Mui-disabled": {
            bgcolor: "action.disabledBackground",
            color: "action.disabled",
            borderColor: "transparent",
          },
        }}
      >
        <Box
          component="span"
          key={isCompleted ? "completed" : pending === "complete" ? "saving" : "markComplete"}
          sx={{
            display: "inline-block",
            animation: justCompleted ? "fadeInUp 0.3s ease-out forwards" : "none",
          }}
        >
          {isCompleted
            ? t("courses.actions.completed")
            : pending === "complete"
              ? t("courses.actions.saving")
              : t("courses.actions.markComplete")}
        </Box>

        {/* CSS Confetti/Particle explosion */}
        {isCompleted && justCompleted && (
          <Box
            sx={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              pointerEvents: "none",
              width: "100%",
              height: "100%",
            }}
          >
            {[...Array(12)].map((_, i) => {
              const angle = (i * 360) / 12;
              const distance = 60 + Math.random() * 40;
              const delay = Math.random() * 0.1;
              const size = 6 + Math.random() * 6;
              // Celebration confetti drawn from the brand ramps (leaf, lake,
              // straw, son, crimson, pine) so it re-themes with the identity.
              const colors = [
                ramps.success[400],
                ramps.info[400],
                ramps.premium[300],
                ramps.accent[400],
                ramps.error[300],
                ramps.primary[400],
              ];
              const color = colors[i % colors.length];

              return (
                <Box
                  key={i}
                  sx={{
                    position: "absolute",
                    top: "50%",
                    left: "50%",
                    width: size,
                    height: size,
                    borderRadius: Math.random() > 0.5 ? "50%" : "3px",
                    backgroundColor: color,
                    animation: `explode 0.8s cubic-bezier(0.1, 0.8, 0.3, 1) ${delay}s both`,
                    "@keyframes explode": {
                      "0%": {
                        transform: "translate(-50%, -50%) scale(0)",
                        opacity: 1,
                      },
                      "80%": {
                        opacity: 0.8,
                      },
                      "100%": {
                        transform: `translate(calc(-50% + ${Math.cos((angle * Math.PI) / 180) * distance}px), calc(-50% + ${Math.sin((angle * Math.PI) / 180) * distance}px)) scale(0)`,
                        opacity: 0,
                      },
                    },
                  }}
                />
              );
            })}
          </Box>
        )}
      </Button>
    </Stack>
  );
}
