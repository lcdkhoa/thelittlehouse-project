/**
 * Backfill: every ASSIGNMENT lesson must own an Assignment config row (D-255).
 *
 * Before the fix, creating a lesson as ASSIGNMENT — or switching an existing
 * lesson to it — never created that row, and the player then hid the whole
 * submit form without a word (the API returns `assignment: null` and the client
 * rendered nothing). Idempotent: re-running is harmless.
 *
 * Run: npm run db:backfill:assignments
 */
import { config as loadEnv } from "dotenv";

// Load env BEFORE importing the Prisma client — src/lib/prisma.ts throws on
// import when DATABASE_URL is absent. Mirrors prisma/seed.ts.
loadEnv({ path: ".env.local" });
loadEnv();

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  try {
    const missing = await prisma.lesson.findMany({
      where: { type: "ASSIGNMENT", assignment: { is: null } },
      select: { id: true, title: true },
    });
    console.log(`ASSIGNMENT lessons missing an Assignment row: ${missing.length}`);
    for (const lesson of missing) {
      await prisma.assignment.create({ data: { lessonId: lesson.id } });
      console.log(`  + ${lesson.id} ${JSON.stringify(lesson.title)}`);
    }
    console.log("Done.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
