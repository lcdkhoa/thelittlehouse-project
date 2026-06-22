import "server-only";
import type { EmailMessage, EmailProvider } from "../types";

/**
 * Dev provider: prints the email (and any links it contains) to the server
 * console instead of sending. The default in non-production so local sign-up /
 * magic-link / reset flows work with zero configuration — copy the link from
 * the terminal.
 */
export function createConsoleProvider(): EmailProvider {
  return {
    name: "console",
    async send(message: EmailMessage) {
      const links = extractLinks(message.text ?? message.html);
      console.info(
        [
          "",
          "──────── ✉️  EMAIL (console provider) ────────",
          `To:      ${message.to}`,
          `Subject: ${message.subject}`,
          links.length ? `Links:\n  ${links.join("\n  ")}` : "(no links found)",
          "──────────────────────────────────────────────",
          "",
        ].join("\n"),
      );
    },
  };
}

function extractLinks(body: string): string[] {
  const matches = body.match(/https?:\/\/[^\s"'<>)]+/g);
  return matches ? Array.from(new Set(matches)) : [];
}
