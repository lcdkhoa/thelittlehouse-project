import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function GearIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      {/* 8 teeth generated on the circle (r out 8.9, root 6.5, half-angle 9°) rather
       than hand-plotted, so every tooth is identical. */}
      <path d="M10.61 3.21A8.9 8.9 0 0 1 13.39 3.21L13.52 5.68A6.5 6.5 0 0 1 15.4 6.46L17.23 4.8A8.9 8.9 0 0 1 19.2 6.77L17.54 8.6A6.5 6.5 0 0 1 18.32 10.48L20.79 10.61A8.9 8.9 0 0 1 20.79 13.39L18.32 13.52A6.5 6.5 0 0 1 17.54 15.4L19.2 17.23A8.9 8.9 0 0 1 17.23 19.2L15.4 17.54A6.5 6.5 0 0 1 13.52 18.32L13.39 20.79A8.9 8.9 0 0 1 10.61 20.79L10.48 18.32A6.5 6.5 0 0 1 8.6 17.54L6.77 19.2A8.9 8.9 0 0 1 4.8 17.23L6.46 15.4A6.5 6.5 0 0 1 5.68 13.52L3.21 13.39A8.9 8.9 0 0 1 3.21 10.61L5.68 10.48A6.5 6.5 0 0 1 6.46 8.6L4.8 6.77A8.9 8.9 0 0 1 6.77 4.8L8.6 6.46A6.5 6.5 0 0 1 10.48 5.68Z" />
      <circle cx="12" cy="12" r="3.25" />
    </IconBase>
  );
}
