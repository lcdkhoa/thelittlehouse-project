-- Migration: course_overview_series_bio
-- Course overview page + series light + instructor profile (D-147):
--   * course_series: ordered shelf of related courses owned by one teacher
--   * courses.outcomes / seriesId / seriesOrder
--   * users.bio (public instructor intro; editor deferred)
-- Non-destructive (additive only). Hand-authored because `prisma migrate dev`
-- cannot replay the Supabase-only `auth` schema in its shadow database.

CREATE TABLE "littlehouse"."course_series" (
  "id"        TEXT NOT NULL,
  "slug"      TEXT NOT NULL,
  "title"     TEXT NOT NULL,
  "excerpt"   TEXT,
  "ownerId"   TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "course_series_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "course_series_slug_key" ON "littlehouse"."course_series"("slug");
CREATE INDEX "course_series_ownerId_idx" ON "littlehouse"."course_series"("ownerId");

ALTER TABLE "littlehouse"."course_series"
  ADD CONSTRAINT "course_series_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "littlehouse"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "littlehouse"."courses"
  ADD COLUMN "outcomes"    TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN "seriesId"    TEXT,
  ADD COLUMN "seriesOrder" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "courses_seriesId_idx" ON "littlehouse"."courses"("seriesId");

ALTER TABLE "littlehouse"."courses"
  ADD CONSTRAINT "courses_seriesId_fkey"
  FOREIGN KEY ("seriesId") REFERENCES "littlehouse"."course_series"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "littlehouse"."users"
  ADD COLUMN "bio" TEXT;
