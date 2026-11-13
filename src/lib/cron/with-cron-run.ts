import "server-only";

import { logEvent, reportError } from "@/lib/observability";
import { truncate } from "@/lib/observability/redact";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import type { CronName } from "./registry";

export function extractBodySummaryAndError(body: unknown): {
  summary: unknown;
  error: string | null;
} {
  let summary: unknown = undefined;
  let error: string | null = null;

  if (body && typeof body === "object") {
    const obj = body as Record<string, unknown>;
    if (obj.data !== undefined) {
      summary = obj.data;
    } else if (obj.success !== undefined) {
      const { success: _s, error: _e, ...rest } = obj;
      summary = Object.keys(rest).length > 0 ? rest : undefined;
    } else {
      summary = obj;
    }

    if (obj.error) {
      const raw = typeof obj.error === "string" ? obj.error : JSON.stringify(obj.error);
      error = truncate(raw, 1024);
    }
  }

  return { summary, error };
}

export async function withCronRun(
  name: CronName,
  handler: () => Promise<Response>,
): Promise<Response> {
  const startedAt = new Date();
  let runId: string | null = null;

  try {
    const run = await prisma.cronRun.create({
      data: {
        name,
        startedAt,
      },
      select: { id: true },
    });
    runId = run?.id ?? null;
  } catch (err) {
    reportError(err, { source: "cron", route: name });
  }

  let response: Response;
  try {
    response = await handler();
  } catch (err) {
    const finishedAt = new Date();
    const durationMs = finishedAt.getTime() - startedAt.getTime();
    const errMessage = err instanceof Error ? err.message : String(err);
    const truncatedErr = truncate(errMessage, 1024);

    if (runId) {
      try {
        await prisma.cronRun.update({
          where: { id: runId },
          data: {
            finishedAt,
            ok: false,
            httpStatus: 500,
            durationMs,
            error: truncatedErr,
          },
        });
      } catch (updateErr) {
        reportError(updateErr, { source: "cron", route: name });
      }
    }

    logEvent("info", "cron", `${name} done`, {
      ok: false,
      httpStatus: 500,
      durationMs,
      error: truncatedErr,
    });

    throw err;
  }

  const finishedAt = new Date();
  const durationMs = finishedAt.getTime() - startedAt.getTime();
  const ok = response.status >= 200 && response.status < 300;
  const httpStatus = response.status;

  let summary: unknown = undefined;
  let error: string | null = null;

  try {
    const cloned = response.clone();
    const contentType = cloned.headers.get("content-type");
    if (contentType && contentType.includes("application/json")) {
      const body = await cloned.json();
      const extracted = extractBodySummaryAndError(body);
      summary = extracted.summary;
      error = extracted.error;
    }
  } catch {
    // Không ném nếu parse body thất bại
  }

  if (runId) {
    try {
      const updateData: Prisma.CronRunUpdateInput = {
        finishedAt,
        ok,
        httpStatus,
        durationMs,
      };
      if (summary !== undefined) {
        updateData.summary =
          summary === null ? Prisma.JsonNull : (summary as Prisma.InputJsonValue);
      }
      if (error !== null) {
        updateData.error = error;
      }
      await prisma.cronRun.update({
        where: { id: runId },
        data: updateData,
      });
    } catch (err) {
      reportError(err, { source: "cron", route: name });
    }
  }

  logEvent("info", "cron", `${name} done`, {
    ok,
    httpStatus,
    durationMs,
  });

  return response;
}
