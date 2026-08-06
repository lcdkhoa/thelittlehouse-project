/** Facebook's "f" mark. Fixed brand color (#1877F2) — not wired into any
 *  screen yet (owner call, 2026-08-06); available for a future login button
 *  or share target. */
export default function FacebookIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false">
      <path
        d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.78-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0 0 22 12z"
        fill="#1877F2"
      />
    </svg>
  );
}
