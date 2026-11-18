-- FK + catalog indexes (D-455 F9). Additive only.

-- CreateIndex
CREATE INDEX "quiz_attempts_lessonId_idx" ON "littlehouse"."quiz_attempts"("lessonId");

-- CreateIndex
CREATE INDEX "discussion_messages_userId_idx" ON "littlehouse"."discussion_messages"("userId");

-- CreateIndex
CREATE INDEX "lesson_notes_courseId_idx" ON "littlehouse"."lesson_notes"("courseId");

-- CreateIndex
CREATE INDEX "orders_discountId_idx" ON "littlehouse"."orders"("discountId");

-- CreateIndex
CREATE INDEX "lesson_attachments_uploadedById_idx" ON "littlehouse"."lesson_attachments"("uploadedById");

-- CreateIndex
CREATE INDEX "media_assets_uploadedById_idx" ON "littlehouse"."media_assets"("uploadedById");

-- CreateIndex
CREATE INDEX "course_teachers_invitedById_idx" ON "littlehouse"."course_teachers"("invitedById");

-- CreateIndex
CREATE INDEX "live_sessions_createdById_idx" ON "littlehouse"."live_sessions"("createdById");

-- CreateIndex
CREATE INDEX "courses_visibility_idx" ON "littlehouse"."courses"("visibility");
