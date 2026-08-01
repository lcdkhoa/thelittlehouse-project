-- Drop the `username` column from users (D-313).
--
-- Reverses the `username` part of 20260624000000_add_profile_fields. The column
-- was never a login credential: Better Auth is configured without the
-- `username()` plugin, so sign-in was always email+password / magic link /
-- OAuth. It was never displayed anywhere either (the instructor profile select
-- does not include it), and every `/instructor/...` link in the app is built
-- from `user.id`. 4 of 25 rows had a value; they are intentionally discarded.
--
-- DESTRUCTIVE + ORDER-SENSITIVE: the running app must already be on code that
-- does not reference the column (Better Auth reads `additionalFields` on every
-- session load) before this runs. Deploy first, then apply.

DROP INDEX IF EXISTS "littlehouse"."users_username_key";

ALTER TABLE "littlehouse"."users" DROP COLUMN IF EXISTS "username";
