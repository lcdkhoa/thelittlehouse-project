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

export function formatIncidentKey(key: string): string {
  if (key === "db") return "Cơ sở dữ liệu không trả lời";
  if (key === "logdir") return "Thư mục log không ghi được";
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
