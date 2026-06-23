-- Realtime authorization for the notification inbox (Phase 8, slice 3).
--
-- The app authenticates with Better Auth, not Supabase Auth. The browser
-- subscribes to Realtime with a short-lived JWT minted server-side carrying
-- `sub = <userId>` and `role = authenticated` (see src/lib/supabase-token.ts).
-- These policies let that role read only its own rows over the Realtime channel.
--
-- NOTE: the Prisma runtime/CLI connection uses the table-owner role, which
-- bypasses RLS — so the application API is unaffected by these policies. RLS
-- here gates only the `authenticated` Realtime path. The `littlehouse` schema is
-- not exposed via PostgREST, so granting SELECT to `authenticated` does not open
-- a REST read path.

-- ── Let the authenticated (Realtime) role reach the tables ──
GRANT USAGE ON SCHEMA "littlehouse" TO authenticated;
GRANT SELECT ON "littlehouse"."notifications" TO authenticated;
GRANT SELECT ON "littlehouse"."notification_receipts" TO authenticated;

-- ── Enable row-level security ──
ALTER TABLE "littlehouse"."notifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "littlehouse"."notification_receipts" ENABLE ROW LEVEL SECURITY;

-- ── Policies: a user sees their own notifications + ALL broadcasts; and only
--    their own receipts. Match the JWT `sub` (text) against the cuid `userId`
--    column (auth.uid() casts to uuid and would fail on cuids). ──
CREATE POLICY "notifications_own_or_broadcast_select"
  ON "littlehouse"."notifications"
  FOR SELECT
  TO authenticated
  USING ("userId" = (auth.jwt() ->> 'sub') OR "audience" = 'ALL');

CREATE POLICY "notification_receipts_own_select"
  ON "littlehouse"."notification_receipts"
  FOR SELECT
  TO authenticated
  USING ("userId" = (auth.jwt() ->> 'sub'));

-- ── Add the tables to the Realtime publication (idempotent guard) ──
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'littlehouse' AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE "littlehouse"."notifications";
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'littlehouse' AND tablename = 'notification_receipts'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE "littlehouse"."notification_receipts";
  END IF;
END $$;
