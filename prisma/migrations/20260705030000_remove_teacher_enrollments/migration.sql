-- D-150: teachers author, they don't learn — the `teacher` role can no longer
-- enroll (server-blocked in every enrollment-creating route). Remove the legacy
-- enrollments teachers accumulated before the rule existed. LessonProgress /
-- QuizAttempt rows are left untouched (unenroll keeps learning data by design).
DELETE FROM "littlehouse"."enrollments" e
USING "littlehouse"."users" u
WHERE e."userId" = u.id
  AND u."role" = 'teacher';
