export type DisplayStatus = "new" | "resolved" | "regressed" | "ignored";

export interface IssueStatusSnapshot {
  status: "OPEN" | "RESOLVED" | "IGNORED";
  resolvedAt: Date | null;
}

// So sánh mốc thời gian bằng getTime()
export function deriveStatus(issue: IssueStatusSnapshot | null, lastSeen: Date): DisplayStatus {
  if (!issue) return "new";
  if (issue.status === "IGNORED") return "ignored";
  if (issue.status === "OPEN") return "new";
  const resolvedAt = issue.resolvedAt;
  if (!resolvedAt) return "resolved";
  return lastSeen.getTime() > resolvedAt.getTime() ? "regressed" : "resolved";
}

export const needsAttention = (status: DisplayStatus): boolean =>
  status === "new" || status === "regressed";
