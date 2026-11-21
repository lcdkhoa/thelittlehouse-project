export type LogLevel = "info" | "warn" | "error";

export type LogSource =
  "api" | "render" | "cron" | "email" | "auth" | "payment" | "admin" | "access";

export interface LogLine {
  ts: string;
  level: LogLevel;
  source: LogSource;
  msg: string;
  version: string;
  fp?: string;
  route?: string;
  method?: string;
  url?: string;
  status?: number;
  userId?: string;
  requestId?: string;
  ua?: string;
  stack?: string;
  fields?: Record<string, unknown>;
}

export interface ErrorContext {
  source: LogSource;
  level?: "error" | "warn";
  route?: string;
  method?: string;
  status?: number;
  userId?: string;
  requestId?: string;
  req?: Request;
  fields?: Record<string, unknown>;
}
