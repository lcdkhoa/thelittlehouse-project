import "server-only";
import { logEvent, reportError } from "@/lib/observability";
import { createConsoleProvider } from "./providers/console";
import { createResendProvider } from "./providers/resend";
import type { EmailMessage, EmailProvider } from "./types";

/**
 * Email entrypoint. Everything sends through `sendEmail`; the concrete provider
 * is resolved once from `EMAIL_PROVIDER` (default: console in dev, resend in
 * prod). Add a new provider by importing it here and adding a case. See docs/auth.md §5.
 */

let cached: EmailProvider | undefined;

function resolveProvider(): EmailProvider {
  const fallback = process.env.NODE_ENV === "production" ? "resend" : "console";
  const choice = (process.env.EMAIL_PROVIDER ?? fallback).toLowerCase();

  switch (choice) {
    case "resend":
      return createResendProvider();
    case "console":
      return createConsoleProvider();
    // case "smtp": return createSmtpProvider(); // TODO: add nodemailer provider
    default:
      console.warn(`[email] Unknown EMAIL_PROVIDER="${choice}" — falling back to console.`);
      return createConsoleProvider();
  }
}

export function getEmailProvider(): EmailProvider {
  if (!cached) cached = resolveProvider();
  return cached;
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  try {
    await getEmailProvider().send(message);
    logEvent("info", "email", "sent", { subject: message.subject, to: message.to });
  } catch (err) {
    reportError(err, { source: "email" });
    throw err;
  }
}

export type { EmailMessage, EmailProvider } from "./types";
