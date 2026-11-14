import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import sitemap from "./sitemap";

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  resetPrismaMock();
  vi.restoreAllMocks();
  process.env = { ...ORIGINAL_ENV };
  delete process.env.NEXT_PUBLIC_APP_URL;
  delete process.env.VERCEL_URL;
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("sitemap", () => {
  it("always includes static routes (/courses, /teaching, /learning), even with zero public courses", async () => {
    prismaMock.course.findMany.mockResolvedValue([]);

    const entries = await sitemap();

    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({
      url: "http://thelittlehouse.lcdkhoa.com/courses",
      changeFrequency: "daily",
      priority: 1.0,
    });
    expect(entries[1]).toMatchObject({
      url: "http://thelittlehouse.lcdkhoa.com/teaching",
      changeFrequency: "daily",
      priority: 0.9,
    });
    expect(entries[2]).toMatchObject({
      url: "http://thelittlehouse.lcdkhoa.com/learning",
      changeFrequency: "daily",
      priority: 0.9,
    });
  });

  it("appends one weekly entry per PUBLIC course, filtered at the query level", async () => {
    const updatedAt = new Date("2026-01-01T00:00:00.000Z");
    prismaMock.course.findMany.mockResolvedValue([
      { slug: "course-a", updatedAt },
      { slug: "course-b", updatedAt },
    ]);

    const entries = await sitemap();

    expect(prismaMock.course.findMany.mock.calls[0][0].where).toEqual({ visibility: "PUBLIC" });
    expect(entries).toHaveLength(5);
    expect(entries[3]).toEqual({
      url: "http://thelittlehouse.lcdkhoa.com/courses/course-a",
      lastModified: updatedAt,
      changeFrequency: "weekly",
      priority: 0.8,
    });
  });

  it("prefers NEXT_PUBLIC_APP_URL as the base URL when set", async () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://example.com";
    process.env.VERCEL_URL = "vercel-deploy.example.com";
    prismaMock.course.findMany.mockResolvedValue([]);

    const entries = await sitemap();

    expect(entries[0].url).toBe("https://example.com/courses");
  });

  it("falls back to VERCEL_URL (https) when NEXT_PUBLIC_APP_URL is unset", async () => {
    process.env.VERCEL_URL = "vercel-deploy.example.com";
    prismaMock.course.findMany.mockResolvedValue([]);

    const entries = await sitemap();

    expect(entries[0].url).toBe("https://vercel-deploy.example.com/courses");
  });

  it("swallows a Prisma failure and still returns the static route (logged, not thrown)", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.course.findMany.mockRejectedValue(new Error("db down"));

    const entries = await sitemap();

    expect(entries).toHaveLength(3);
    expect(entries[0].url).toBe("http://thelittlehouse.lcdkhoa.com/courses");
    expect(consoleError).toHaveBeenCalled();
  });
});
