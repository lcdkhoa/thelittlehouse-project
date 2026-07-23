import type { MetadataRoute } from "next";
import { getTenantDb } from "@/lib/tenant/db";
import { runAsPlatform } from "@/lib/tenant/with-tenant";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // sitemap runs at build/revalidate time with no request Host. Run under
  // platform scope so the (tenant-scoped) Course read isn't fail-closed for
  // lack of a tenant context; the extension bypasses the tenant filter, which
  // is correct for a cross-tenant public sitemap (single root tenant today).
  return runAsPlatform(async () => {
    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      (process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://thelittlehouse.lcdkhoa.com");

    const staticRoutes: MetadataRoute.Sitemap = [
      {
        url: `${baseUrl}/courses`,
        lastModified: new Date(),
        changeFrequency: "daily",
        priority: 1.0,
      },
    ];

    let courseRoutes: MetadataRoute.Sitemap = [];
    try {
      const courses = await getTenantDb().course.findMany({
        where: { visibility: "PUBLIC" },
        select: { slug: true, updatedAt: true },
      });
      courseRoutes = courses.map((course) => ({
        url: `${baseUrl}/courses/${course.slug}`,
        lastModified: course.updatedAt,
        changeFrequency: "weekly" as const,
        priority: 0.8,
      }));
    } catch (error) {
      console.error("Error fetching courses for sitemap:", error);
    }

    return [...staticRoutes, ...courseRoutes];
  });
}
