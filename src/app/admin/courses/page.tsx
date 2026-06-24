import type { Metadata } from "next";
import { Container, Typography } from "@mui/material";
import { prisma } from "@/lib/prisma";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import CoursesTable from "./CoursesTable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.courses.title");
}

// Admin course management: every non-draft course (public + private), regardless
// of owner. Drafts are intentionally excluded (see the requirement).
export default async function AdminCoursesPage() {
  const t = await getT();
  const courses = await prisma.course.findMany({
    where: { visibility: { in: ["PUBLIC", "PRIVATE"] } },
    orderBy: [{ updatedAt: "desc" }],
    select: {
      id: true,
      slug: true,
      title: true,
      visibility: true,
      owner: { select: { email: true } },
    },
  });

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Typography variant="h3" sx={{ mb: 0.5 }}>
        {t("admin.courses.title")}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {t("admin.courses.subtitle")}
      </Typography>
      <CoursesTable
        courses={courses.map((c) => ({
          id: c.id,
          slug: c.slug,
          title: c.title,
          visibility: c.visibility,
          ownerEmail: c.owner?.email ?? null,
        }))}
      />
    </Container>
  );
}
