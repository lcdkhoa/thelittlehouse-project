export type CronName =
  | "subscriptions"
  | "notifications-cleanup"
  | "unverified-accounts"
  | "media-purge"
  | "course-edit-log-purge"
  | "asr-sweep"
  | "health-check";

export type CronSchedule =
  { everyMinutes: number } | { dailyAtUtc: { hour: number; minute: number } };

export interface CronJobDefinition {
  name: CronName;
  labelKey: string;
  schedule: CronSchedule;
}

export const CRON_JOBS: readonly CronJobDefinition[] = [
  {
    name: "subscriptions",
    labelKey: "admin.health.cron.subscriptions",
    schedule: { dailyAtUtc: { hour: 2, minute: 0 } },
  },
  {
    name: "notifications-cleanup",
    labelKey: "admin.health.cron.notifications-cleanup",
    schedule: { dailyAtUtc: { hour: 3, minute: 0 } },
  },
  {
    name: "unverified-accounts",
    labelKey: "admin.health.cron.unverified-accounts",
    schedule: { dailyAtUtc: { hour: 4, minute: 30 } },
  },
  {
    name: "media-purge",
    labelKey: "admin.health.cron.media-purge",
    schedule: { dailyAtUtc: { hour: 5, minute: 0 } },
  },
  {
    name: "course-edit-log-purge",
    labelKey: "admin.health.cron.course-edit-log-purge",
    schedule: { dailyAtUtc: { hour: 5, minute: 15 } },
  },
  {
    name: "asr-sweep",
    labelKey: "admin.health.cron.asr-sweep",
    schedule: { everyMinutes: 10 },
  },
  {
    name: "health-check",
    labelKey: "admin.health.cron.health-check",
    schedule: { everyMinutes: 15 },
  },
] as const;
