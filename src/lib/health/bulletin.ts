import { deriveStatus } from "@/lib/observability/issue-status";
import type { ErrorGroup } from "@/lib/observability/log-reader";

export function getAlertRecipients(): string[] {
  const raw = process.env.ALERT_EMAILS ?? "";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function selectBulletin(
  groups: ErrorGroup[],
  issues: Map<
    string,
    {
      status: "OPEN" | "RESOLVED" | "IGNORED";
      resolvedAt: Date | null;
      lastNotifiedAt: Date | null;
    }
  >,
): ErrorGroup[] {
  const selected: ErrorGroup[] = [];

  for (const group of groups) {
    if (group.source !== "api" && group.source !== "render") continue;
    if (group.level !== "error") continue;
    const statusCode = group.status ?? group.latest?.status;
    if (statusCode !== 500) continue;

    const issue = issues.get(group.fp) ?? null;
    if (issue?.status === "IGNORED") continue;

    const status = deriveStatus(issue, new Date(group.lastSeen));
    if (status === "new") {
      if (issue?.lastNotifiedAt) continue;
      selected.push(group);
    } else if (status === "regressed") {
      if (
        issue?.lastNotifiedAt &&
        issue.resolvedAt &&
        issue.lastNotifiedAt.getTime() >= issue.resolvedAt.getTime()
      ) {
        continue;
      }
      selected.push(group);
    }

    if (selected.length >= 10) {
      break;
    }
  }

  return selected;
}
