import { config as loadEnv } from "dotenv";

// Load env before constructing the client (robust whether run via
// `prisma db seed` or directly with `tsx prisma/seed.ts`).
loadEnv({ path: ".env.local" });
loadEnv();

import fs from "fs";
import path from "path";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { getObjectText, getR2Client, getR2Bucket } from "../src/utils/cloudflare-bucket";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const SEED_CONTENT_DIR = path.join(process.cwd(), "prisma/seed-content");

/**
 * Uploads the initial MDX content for a seeded article to R2 (`<type>/<id>.mdx`).
 * Idempotent and non-destructive: skips when the object already exists so a
 * re-seed never clobbers content edited via the editor.
 */
async function seedR2Content(type: "learning", slug: string, id: string) {
  const file = path.join(SEED_CONTENT_DIR, type, `${slug}.mdx`);
  if (!fs.existsSync(file)) return;

  const key = `${type}/${id}.mdx`;
  const existing = await getObjectText(key).catch(() => null);
  if (existing != null) {
    console.log(`  R2 skip (exists): ${key}`);
    return;
  }

  await getR2Client().send(
    new PutObjectCommand({
      Bucket: getR2Bucket(),
      Key: key,
      Body: fs.readFileSync(file, "utf8"),
      ContentType: "text/markdown",
    }),
  );
  console.log(`  R2 ← ${key}`);
}

// ─── Seed data (mirrors the former static card configs) ───────────────────────

const learning = [
  {
    id: "f6c71a7b-a88a-4d61-8b01-f33013ef0801",
    title: "Sample",
    excerpt: "testexcerpt",
    coverImage:
      "https://images.unsplash.com/photo-1579353977828-2a4eab540b9a?w=500&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxzZWFyY2h8Mnx8c2FtcGxlfGVufDB8fDB8fHww",
    slug: "/learning/sample",
    date: "2026-05-13",
    author: "Dang Khoa",
    tags: ["chuyên đề", "liên môn", "toàn cầu hóa"],
    category: "Chuyên đề",
    featured: false,
    readTime: 4,
  },
];

// ─── Seeding (idempotent upserts; preserves original ids + display order) ──────

/**
 * Promote the ADMIN_EMAIL account to the `admin` role. Admin is never
 * self-assignable at signup, so this is how the platform owner is granted
 * privileges: sign up normally with that email, then run the seed.
 */
async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) {
    console.log("  (skip admin: ADMIN_EMAIL not set)");
    return;
  }
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    console.log(`  (admin "${email}" not found — sign up with this email, then re-run db:seed)`);
    return;
  }
  if (user.role === "admin") {
    console.log(`  admin already set: ${email}`);
    return;
  }
  await prisma.user.update({ where: { id: user.id }, data: { role: "admin" } });
  console.log(`  ✓ Promoted to admin: ${email}`);
}

async function main() {
  for (const [index, l] of learning.entries()) {
    const { id, ...rest } = l;
    const data = { ...rest, sortOrder: index };
    const row = await prisma.learning.upsert({
      where: { slug: l.slug },
      update: data,
      create: { id, ...data },
    });
    await seedR2Content("learning", l.slug.replace("/learning/", ""), row.id);
  }
  console.log(`✓ Seeded ${learning.length} learning notes`);

  await seedAdmin();
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error("Seeding failed:", error);
    await prisma.$disconnect();
    process.exit(1);
  });
