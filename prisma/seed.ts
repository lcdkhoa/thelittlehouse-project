import { config as loadEnv } from "dotenv";

// Load env before constructing the client (robust whether run via
// `prisma db seed` or directly with `tsx prisma/seed.ts`).
loadEnv({ path: ".env.local" });
loadEnv();

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

/**
 * Promote the ADMIN_EMAIL account to the `admin` role. Admin is never
 * self-assignable at signup, so this is how the platform owner is granted
 * privileges: sign up normally with that email, then run the seed.
 */
async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) {
    console.log("(skip admin: ADMIN_EMAIL not set)");
    return;
  }
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    console.log(`(admin "${email}" not found — sign up with this email, then re-run db:seed)`);
    return;
  }
  if (user.role === "admin") {
    console.log(`admin already set: ${email}`);
    return;
  }
  await prisma.user.update({ where: { id: user.id }, data: { role: "admin" } });
  console.log(`✓ Promoted to admin: ${email}`);
}

async function main() {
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
