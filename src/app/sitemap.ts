import type { MetadataRoute } from "next";
import { getAllPosts } from "@/utils/get-learning-post";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Get base URL from environment variable or use default
  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://lcdkhoa.com");

  // Static routes
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/learning`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 1.0,
    },
  ];

  // Dynamic learning posts
  let learningRoutes: MetadataRoute.Sitemap = [];
  try {
    const posts = await getAllPosts();
    learningRoutes = posts.map((post) => {
      const slug = post.slug.startsWith("/") ? post.slug : `/learning/${post.slug}`;

      return {
        url: `${baseUrl}${slug}`,
        lastModified: post.date ? new Date(post.date) : new Date(),
        changeFrequency: "weekly" as const,
        priority: 0.8,
      };
    });
  } catch (error) {
    console.error("Error fetching learning posts for sitemap:", error);
  }

  return [...staticRoutes, ...learningRoutes];
}
