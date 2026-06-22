/**
 * Provider-agnostic email contract.
 *
 * Auth (and anything else that sends mail) depends on this interface only — never
 * on a concrete provider SDK. Swap providers by adding a file under `providers/`
 * and routing it in `index.ts` via the `EMAIL_PROVIDER` env var. See docs/auth.md §5.
 */

export interface EmailMessage {
  to: string;
  subject: string;
  /** Rendered HTML body. */
  html: string;
  /** Optional plain-text fallback (recommended for deliverability). */
  text?: string;
}

export interface EmailProvider {
  /** Stable id for logging/diagnostics, e.g. "console" | "resend". */
  readonly name: string;
  send(message: EmailMessage): Promise<void>;
}
