-- Comment templates for teachers (D-433, đợt 2b). Additive only.

CREATE TABLE "littlehouse"."comment_templates" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "comment_templates_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "comment_templates_ownerId_idx" ON "littlehouse"."comment_templates"("ownerId");

ALTER TABLE "littlehouse"."comment_templates" ADD CONSTRAINT "comment_templates_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
