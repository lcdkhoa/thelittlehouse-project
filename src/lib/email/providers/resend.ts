import "server-only";
import { Resend } from "resend";
import type { EmailMessage, EmailProvider } from "../types";

/**
 * Production provider backed by Resend. Requires `RESEND_API_KEY` and a verified
 * sender in `EMAIL_FROM` (e.g. "Little House <no-reply@your-domain.com>").
 */
export function createResendProvider(): EmailProvider {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey) {
    throw new Error("RESEND_API_KEY is required when EMAIL_PROVIDER=resend");
  }
  if (!from) {
    throw new Error("EMAIL_FROM is required when EMAIL_PROVIDER=resend");
  }

  const resend = new Resend(apiKey);

  return {
    name: "resend",
    async send(message: EmailMessage) {
      const { error } = await resend.emails.send({
        from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text ?? "",
      });
      if (error) {
        throw new Error(`Resend send failed: ${error.message}`);
      }
    },
  };
}
