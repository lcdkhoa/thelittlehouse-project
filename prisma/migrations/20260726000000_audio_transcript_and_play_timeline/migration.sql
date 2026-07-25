-- Audio transcripts + per-play timeline. Fully additive: 4 columns, no drops,
-- no data rewritten. Existing rows get NULL / an empty array.
--
-- transcript lives on the ASSET so reusing a clip carries its transcript along
-- (D-246/247 media reuse); lessons/questions may override it per usage.
-- playedAt records WHEN each granted play happened — QuizAudioPlay (D-250)
-- counted how many but never when. No backfill is possible for old rows.

ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "transcript" TEXT;
ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "transcriptSource" TEXT;
ALTER TABLE "littlehouse"."lessons" ADD COLUMN "audioTranscript" TEXT;
ALTER TABLE "littlehouse"."quiz_audio_plays" ADD COLUMN "playedAt" TIMESTAMP(3)[];
