export function diffIncidents(
  prevOpen: string[],
  current: string[],
): { opened: string[]; closed: string[] } {
  const prevSet = new Set(prevOpen);
  const currentSet = new Set(current);

  const opened = current.filter((k) => !prevSet.has(k));
  const closed = prevOpen.filter((k) => !currentSet.has(k));

  return { opened, closed };
}

export function formatIncidentKey(
  key: string,
  t?: (key: string, values?: Record<string, string | number>) => string,
): string {
  if (t) {
    if (key === "db") return t("admin.health.incidents.db");
    if (key === "logdir") return t("admin.health.incidents.logdir");
    if (key.startsWith("cron:")) {
      const parts = key.split(":");
      const name = parts[1] ?? "";
      const state = parts[2] ?? "";
      if (state === "failed") return t("admin.health.incidents.cronFailed", { name });
      if (state === "overdue") return t("admin.health.incidents.cronOverdue", { name });
      if (state === "hung") return t("admin.health.incidents.cronHung", { name });
      return `Cron ${name} (${state})`;
    }
    return key;
  }
  if (key === "db") return "Không kết nối được cơ sở dữ liệu";
  if (key === "logdir") return "Ổ log không ghi được";
  if (key.startsWith("cron:")) {
    const parts = key.split(":");
    const name = parts[1] ?? "";
    const state = parts[2] ?? "";
    if (state === "failed") return `Cron ${name} hỏng`;
    if (state === "overdue") return `Cron ${name} quá giờ`;
    if (state === "hung") return `Cron ${name} treo`;
    return `Cron ${name} (${state})`;
  }
  return key;
}
