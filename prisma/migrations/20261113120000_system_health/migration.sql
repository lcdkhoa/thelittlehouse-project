-- System health: cron_runs, error_issues, login_events, and users.createdAt index (Phase 5c-2). Additive only.

-- CreateEnum
CREATE TYPE "littlehouse"."ErrorIssueStatus" AS ENUM ('OPEN', 'RESOLVED', 'IGNORED');

-- CreateTable
CREATE TABLE "littlehouse"."cron_runs" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "ok" BOOLEAN,
    "httpStatus" INTEGER,
    "durationMs" INTEGER,
    "summary" JSONB,
    "error" TEXT,

    CONSTRAINT "cron_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "littlehouse"."error_issues" (
    "fingerprint" TEXT NOT NULL,
    "status" "littlehouse"."ErrorIssueStatus" NOT NULL DEFAULT 'OPEN',
    "resolvedAt" TIMESTAMP(3),
    "resolvedVersion" TEXT,
    "updatedById" TEXT,
    "lastNotifiedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "error_issues_pkey" PRIMARY KEY ("fingerprint")
);

-- CreateTable
CREATE TABLE "littlehouse"."login_events" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" TEXT,
    "userAgent" TEXT,
    "deviceId" TEXT,
    "method" TEXT NOT NULL,

    CONSTRAINT "login_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cron_runs_name_startedAt_idx" ON "littlehouse"."cron_runs"("name", "startedAt");

-- CreateIndex
CREATE INDEX "cron_runs_startedAt_idx" ON "littlehouse"."cron_runs"("startedAt");

-- CreateIndex
CREATE INDEX "login_events_userId_createdAt_idx" ON "littlehouse"."login_events"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "login_events_createdAt_idx" ON "littlehouse"."login_events"("createdAt");

-- CreateIndex
CREATE INDEX "users_createdAt_idx" ON "littlehouse"."users"("createdAt");

-- AddForeignKey
ALTER TABLE "littlehouse"."login_events" ADD CONSTRAINT "login_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
