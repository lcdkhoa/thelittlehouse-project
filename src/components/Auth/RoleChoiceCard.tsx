// ─── RoleChoiceCard — the "Học sinh / Giáo viên" picker card ─────────────────
// One component for BOTH places the choice is offered, so they can't drift:
//   • /signup            — two compact cards side by side, ONE choice
//                          (`selectable` + shared `name`), trailing check dot.
//   • /onboarding/role   — two wide stacked cards that commit on click, so they
//                          are plain buttons with a trailing arrow.
//
// The selectable mode wraps a real, visually-hidden `<input type="radio">`
// rather than painting `role="radio"` onto a button: native radios keep the
// arrow-key navigation and single tab stop that MUI's `RadioGroup` gave before
// the redesign. Faking the role would have quietly dropped both.
"use client";

import { ChalkboardIcon, ChevronIcon, GraduationCapIcon } from "@/components/icons";
import { Box, Typography } from "@mui/material";
import { alpha, useTheme, type SxProps, type Theme } from "@mui/material/styles";

export type ChoosableRole = "student" | "teacher";

export const ROLE_STEP_KEYS = {
  teacher: [
    "auth.roleSteps.teacher.step1",
    "auth.roleSteps.teacher.step2",
    "auth.roleSteps.teacher.step3",
  ],
  student: [
    "auth.roleSteps.student.step1",
    "auth.roleSteps.student.step2",
    "auth.roleSteps.student.step3",
  ],
} as const;

export interface RoleChoiceCardProps {
  role: ChoosableRole;
  title: string;
  description: string;
  /** Ordered starter steps rendered under the description; omit or [] for none. */
  steps?: string[];
  /** "sm" = the two-up signup row; "lg" = the stacked onboarding list. */
  size?: "sm" | "lg";
  /** Render as one option of a radio group (signup) instead of an action button. */
  selectable?: boolean;
  /** Radio group name — all options of one choice must share it. */
  name?: string;
  selected?: boolean;
  disabled?: boolean;
  onSelect: (role: ChoosableRole) => void;
}

export default function RoleChoiceCard({
  role,
  title,
  description,
  steps,
  size = "sm",
  selectable = false,
  name = "role",
  selected = false,
  disabled = false,
  onSelect,
}: RoleChoiceCardProps) {
  const theme = useTheme();
  const large = size === "lg";
  const Icon = role === "student" ? GraduationCapIcon : ChalkboardIcon;
  // Student reads as the "lake" info hue, teacher as the straw/premium hue —
  // the same two identities used for tier chrome elsewhere.
  const tone = role === "student" ? theme.palette.info : theme.palette.warning;
  const iconBox = large ? 48 : 36;
  const stepList = steps ?? [];

  const surfaceSx: SxProps<Theme> = {
    width: "100%",
    position: "relative", // anchors the visually-hidden radio
    display: "flex",
    alignItems: "center",
    gap: large ? 2 : 1.25,
    textAlign: "left",
    px: large ? 2.5 : 2,
    py: large ? 2.5 : 1.75,
    borderRadius: large ? "14px" : "12px",
    border: "1.5px solid",
    borderColor: selected ? "primary.main" : "divider",
    boxShadow: selected ? `0 0 0 1px ${theme.palette.primary.main}` : "none",
    backgroundColor: selected ? alpha(theme.palette.primary.main, 0.06) : "background.paper",
    cursor: disabled ? "default" : "pointer",
    opacity: disabled ? 0.55 : 1,
    transition: "border-color .2s ease, background-color .2s ease, transform .2s ease",
    // The visually-hidden radio still takes focus; show the ring on the card.
    "&:has(input:focus-visible)": {
      outline: `2px solid ${theme.palette.primary.main}`,
      outlineOffset: 2,
    },
    // Guarded in JS, not with `:not(:disabled)`: a <label> is never `:disabled`,
    // so the CSS-only guard would keep hovering a card the caller had disabled.
    ...(disabled
      ? null
      : {
          "@media (hover: hover)": {
            "&:hover": {
              borderColor: "primary.light",
              backgroundColor: alpha(theme.palette.primary.main, 0.06),
              ...(large ? { transform: "translateY(-2px)" } : null),
            },
            "&:hover .lh-role-arrow": {
              color: theme.palette.primary.main,
              transform: "rotate(-90deg) translateX(3px)",
            },
          },
        }),
    "@media (prefers-reduced-motion: reduce)": {
      transition: "none",
      "&:hover": { transform: "none" },
    },
  };

  const body = (
    <>
      <Box
        aria-hidden
        sx={{
          width: iconBox,
          height: iconBox,
          flexShrink: 0,
          borderRadius: large ? "14px" : "10px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: tone.dark,
          backgroundColor: alpha(tone.main, 0.16),
        }}
      >
        <Icon size={large ? 22 : 18} />
      </Box>

      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography
          variant={large ? "subtitle1" : "body2"}
          sx={{ fontWeight: 600, lineHeight: 1.3 }}
        >
          {title}
        </Typography>
        <Typography
          variant="caption"
          color="text.secondary"
          component="span"
          sx={{ display: "block", mt: 0.25, lineHeight: 1.35 }}
        >
          {description}
        </Typography>
        {stepList.length > 0 ? (
          <Box
            component="span"
            data-testid="role-steps"
            sx={{ display: "flex", flexDirection: "column", gap: 0.25, mt: 0.75 }}
          >
            {stepList.map((step, index) => (
              <Box key={step} component="span" sx={{ display: "flex", gap: 0.75 }}>
                <Typography
                  variant="caption"
                  component="span"
                  sx={{ fontWeight: 600, color: "text.secondary" }}
                >
                  {`${index + 1}.`}
                </Typography>
                <Typography variant="caption" component="span">
                  {step}
                </Typography>
              </Box>
            ))}
          </Box>
        ) : null}
      </Box>
    </>
  );

  if (selectable) {
    return (
      <Box component="label" sx={surfaceSx}>
        <Box
          component="input"
          type="radio"
          name={name}
          value={role}
          checked={selected}
          disabled={disabled}
          onChange={() => onSelect(role)}
          // Hidden from sight, NOT from the accessibility tree or the tab order:
          // `display:none` / `visibility:hidden` would take the radio out of the
          // group and break arrow-key selection. It stays click-through-able on
          // purpose too — `pointer-events:none` would make the control
          // unreachable for anything that targets the input rather than the
          // label (assistive tooling, automation).
          sx={{ position: "absolute", width: 1, height: 1, opacity: 0, margin: 0 }}
        />
        {body}
        <Box
          aria-hidden
          sx={{
            width: 18,
            height: 18,
            flexShrink: 0,
            borderRadius: "50%",
            border: "2px solid",
            borderColor: selected ? "primary.main" : "divider",
            backgroundColor: selected ? "primary.main" : "transparent",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transition: "all .2s ease",
          }}
        >
          {selected ? (
            <Box
              sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: "primary.contrastText" }}
            />
          ) : null}
        </Box>
      </Box>
    );
  }

  return (
    <Box
      component="button"
      type="button"
      disabled={disabled}
      onClick={() => onSelect(role)}
      sx={surfaceSx}
    >
      {body}
      <ChevronIcon
        className="lh-role-arrow"
        size={20}
        sx={{
          ml: "auto",
          flexShrink: 0,
          color: "text.disabled",
          transform: "rotate(-90deg)",
          transition: "color .15s ease, transform .15s ease",
        }}
      />
    </Box>
  );
}
