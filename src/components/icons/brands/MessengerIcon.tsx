/** Messenger's gradient chat-bubble mark. Not wired into any screen yet
 *  (owner call, 2026-08-06); available for a future share target. */
export default function MessengerIcon({ size = 18 }: { size?: number }) {
  const gradientId = "lh-messenger-gradient";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="24" x2="24" y2="0">
          <stop offset="0%" stopColor="#0099FF" />
          <stop offset="50%" stopColor="#A033FF" />
          <stop offset="100%" stopColor="#FF5280" />
        </linearGradient>
      </defs>
      <path
        d="M12 2C6.48 2 2 6.15 2 11.27c0 2.9 1.4 5.5 3.7 7.24V22l3.38-1.86c.93.26 1.9.4 2.92.4 5.52 0 10-4.15 10-9.27S17.52 2 12 2z"
        fill={`url(#${gradientId})`}
      />
      <path
        d="M7.5 13.2l3.02-4.79a.6.6 0 0 1 .9-.15l2.05 1.53a.6.6 0 0 0 .72 0l3.23-2.45c.42-.32.96.17.68.62l-3.02 4.79a.6.6 0 0 1-.9.15l-2.05-1.53a.6.6 0 0 0-.72 0l-3.23 2.45c-.42.32-.96-.17-.68-.62z"
        fill="#FFFFFF"
      />
    </svg>
  );
}
