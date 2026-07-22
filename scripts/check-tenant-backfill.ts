/** The 34 tenant-scoped tables that must have every row backfilled (P1a). */
export const SCOPED_TABLES = [
  "users", "categories", "course_series", "courses", "course_favorites",
  "lesson_notes", "course_invites", "admin_audit_logs", "course_settings",
  "course_proctor_configs", "course_cert_configs", "certificates",
  "cert_revocation_requests", "modules", "lessons", "media_assets", "sections",
  "quizzes", "questions", "question_options", "bank_questions",
  "bank_question_options", "assignments", "submissions", "enrollments",
  "lesson_progress", "quiz_attempts", "discussion_messages", "module_unlocks",
  "notifications", "notification_receipts", "notification_preferences",
  "course_teachers", "live_sessions",
] as const;

export function summarize(
  rows: { table: string; nullCount: number }[],
): { ok: boolean; offenders: string[] } {
  const offenders = rows.filter((r) => r.nullCount > 0).map((r) => r.table);
  return { ok: offenders.length === 0, offenders };
}

async function main() {
  // Lazy import to avoid DB connection at module load time (keeps unit test pure)
  const { prisma } = await import("@/lib/prisma");

  const rows: { table: string; nullCount: number }[] = [];
  for (const table of SCOPED_TABLES) {
    const res = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
      `SELECT COUNT(*)::bigint AS count FROM "littlehouse"."${table}" WHERE "tenant_id" IS NULL`,
    );
    rows.push({ table, nullCount: Number(res[0]?.count ?? 0) });
  }
  const { ok, offenders } = summarize(rows);
  const root = await prisma.$queryRawUnsafe<{ id: string }[]>(
    `SELECT id FROM "littlehouse"."tenants" WHERE id = 'root'`,
  );
  const superAdmin = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
    `SELECT COUNT(*)::bigint AS count FROM "littlehouse"."users" WHERE role = 'super-admin'`,
  );
  console.log(JSON.stringify({ ok, offenders, rootExists: root.length === 1, superAdmins: Number(superAdmin[0]?.count ?? 0) }, null, 2));
  if (!ok || root.length !== 1) process.exit(1);
}

if (process.argv[1]?.includes("check-tenant-backfill")) {
  main().finally(() => {
    import("@/lib/prisma").then(({ prisma }) => prisma.$disconnect());
  });
}
