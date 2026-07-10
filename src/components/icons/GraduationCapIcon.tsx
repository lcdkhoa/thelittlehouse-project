import IconBase from "./IconBase";
import type { IconProps } from "./types";

/**
 * Graduation cap (mortarboard) — the "school / course" identity for learner
 * surfaces (S1 discovery + overview), replacing the reused MUI `SchoolOutlined`
 * cover/placeholder glyph. Board + cap band + a small tassel bob.
 */
export default function GraduationCapIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3.5 22 7.5 12 11.5 2 7.5 12 3.5Z" />
      <path d="M6 9.1v3.9c0 1.7 2.7 3 6 3s6-1.3 6-3V9.1" />
      <path d="M22 7.5v5.2" />
      <circle cx="22" cy="13.7" r="1" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
