// ─── AuthTextField — ModernTextField preset for the auth split-panel ─────────
// NOT a fork: it is the shared `ModernTextField` with the two settings the auth
// design asks for (`labelPlacement="above"` + a field surface that lifts off the
// page ground). Kept here so the seven auth pages don't each repeat the same
// `sx`, and so a change to the auth field look is a one-file change.
//
// The surface is paper-WHITE because the shell now sits on the landing's linen
// ground: a linen field on a linen page would have no edge at all.
"use client";

import ModernTextField, { type ModernTextFieldProps } from "@/components/ModernTextField";

export default function AuthTextField({ sx, ...props }: ModernTextFieldProps) {
  return (
    <ModernTextField
      labelPlacement="above"
      // Đ-7 made "field" (subtitle2 14px/600, text.primary) the default label
      // shape so the authoring drawers keep their look. Auth asked for the
      // smaller, quieter label (D-328), so it opts back into that explicitly —
      // before `{...props}` so a call site can still override.
      labelVariant="compact"
      fullWidth
      {...props}
      sx={[
        {
          "& .MuiOutlinedInput-root": {
            backgroundColor: "background.paper",
            transition: "background-color .2s ease",
            "& fieldset": { borderWidth: "1.5px" },
          },
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    />
  );
}
