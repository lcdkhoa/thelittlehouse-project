-- Dark mode removed site-wide: the app is light-only, so the per-course
-- light/dark override on course_settings is dropped. The other viewing
-- preferences (background/reading layout) are unaffected.
ALTER TABLE "littlehouse"."course_settings" DROP COLUMN "theme";
