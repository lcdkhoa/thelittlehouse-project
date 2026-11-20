import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  courseAnnouncementSchema,
  courseUpdateSchema,
  discussionMessageSchema,
  httpUrl,
  lessonUpdateSchema,
  mediaFields,
  notificationBroadcastSchema,
  questionDataSchema,
  updateProfileSchema,
} from "./validation";

const BAD = ["javascript:alert(1)", "data:text/html,x", "ftp://a.b/c", "not a url"];

describe("httpUrl", () => {
  const schema = httpUrl();

  it("accepts https and http", () => {
    expect(schema.safeParse("https://a.b/c").success).toBe(true);
    expect(schema.safeParse("http://a.b").success).toBe(true);
  });

  it("rejects javascript:, data:, ftp: and text that is not a URL", () => {
    for (const v of BAD) expect(schema.safeParse(v).success, v).toBe(false);
  });

  it("trims surrounding whitespace before the check", () => {
    expect(schema.parse("  https://a.b/c  ")).toBe("https://a.b/c");
  });

  it("uses the custom message when one is given", () => {
    const r = httpUrl("errors.field.custom").safeParse("javascript:alert(1)");
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message)).toContain("errors.field.custom");
  });

  it("chains .max() after it", () => {
    expect(httpUrl().max(10).safeParse("https://a.b/very/long/path").success).toBe(false);
    expect(httpUrl().max(40).safeParse("https://a.b/short").success).toBe(true);
  });
});

describe("URL fields reject non-http schemes through their real schema", () => {
  it("profile image (updateProfileSchema.image)", () => {
    expect(updateProfileSchema.safeParse({ image: "javascript:alert(1)" }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ image: "https://cdn.example/a.png" }).success).toBe(
      true,
    );
    expect(updateProfileSchema.safeParse({ image: null }).success).toBe(true);
  });

  it("course bgImage (courseUpdateSchema.bgImage)", () => {
    expect(courseUpdateSchema.safeParse({ bgImage: "data:image/svg+xml,x" }).success).toBe(false);
    expect(courseUpdateSchema.safeParse({ bgImage: "https://cdn.example/bg.jpg" }).success).toBe(
      true,
    );
    expect(courseUpdateSchema.safeParse({ bgImage: null }).success).toBe(true);
  });

  it("lesson videoUrl (lessonUpdateSchema.videoUrl)", () => {
    expect(lessonUpdateSchema.safeParse({ videoUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(lessonUpdateSchema.safeParse({ videoUrl: "https://video.example/v" }).success).toBe(
      true,
    );
    expect(lessonUpdateSchema.safeParse({ videoUrl: null }).success).toBe(true);
  });

  it("lesson audioUrl (lessonUpdateSchema.audioUrl)", () => {
    expect(lessonUpdateSchema.safeParse({ audioUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(lessonUpdateSchema.safeParse({ audioUrl: "https://audio.example/a.mp3" }).success).toBe(
      true,
    );
    expect(lessonUpdateSchema.safeParse({ audioUrl: null }).success).toBe(true);
  });

  it("media mediaUrl (mediaFields.mediaUrl)", () => {
    const media = z.object(mediaFields);
    expect(media.safeParse({ mediaUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(media.safeParse({ mediaUrl: "https://res.example/i.png" }).success).toBe(true);
    expect(media.safeParse({ mediaUrl: null }).success).toBe(true);
  });

  it("matching pair media {url, kind} (questionDataSchema.pairs[].leftMedia)", () => {
    const pair = (url: string) => ({
      pairs: [{ left: "a", right: "b", leftMedia: { url, kind: "IMAGE" } }],
    });
    expect(questionDataSchema.safeParse(pair("javascript:alert(1)")).success).toBe(false);
    expect(questionDataSchema.safeParse(pair("https://res.example/i.png")).success).toBe(true);
  });

  it("discussion imageUrl (discussionMessageSchema.imageUrl)", () => {
    expect(discussionMessageSchema.safeParse({ imageUrl: "javascript:alert(1)" }).success).toBe(
      false,
    );
    expect(
      discussionMessageSchema.safeParse({ imageUrl: "https://res.example/i.png" }).success,
    ).toBe(true);
  });
});

/**
 * The same schema serves the admin broadcast composer and the teacher
 * announcement form (owner or co-teacher). A stored ctaUrl ends up in
 * router.push, so a protocol-relative value must never pass validation.
 */
describe("ctaUrl rejects protocol-relative paths", () => {
  const broadcast = (ctaUrl: string) =>
    notificationBroadcastSchema.safeParse({ type: "SYSTEM", title: "t", body: "b", ctaUrl });
  const announcement = (ctaUrl: string) =>
    courseAnnouncementSchema.safeParse({ title: "t", body: "b", classId: "c1", ctaUrl });

  it("admin broadcast rejects //host and /\\host, accepts an internal path", () => {
    expect(broadcast("//evil.example").success).toBe(false);
    expect(broadcast("/\\evil").success).toBe(false);
    expect(broadcast("/courses/x").success).toBe(true);
  });

  it("teacher announcement (owner or co-teacher) rejects //host and /\\host", () => {
    expect(announcement("//evil.example").success).toBe(false);
    expect(announcement("/\\evil").success).toBe(false);
    expect(announcement("/courses/x").success).toBe(true);
  });
});

describe("course coverImage (courseUpdateSchema.coverImage)", () => {
  it("rejects javascript: and accepts an https URL or null", () => {
    expect(courseUpdateSchema.safeParse({ coverImage: "javascript:x" }).success).toBe(false);
    expect(courseUpdateSchema.safeParse({ coverImage: "https://a.b/c.png" }).success).toBe(true);
    expect(courseUpdateSchema.safeParse({ coverImage: null }).success).toBe(true);
  });
});

describe("course CSS fields (D-460 R1)", () => {
  it("rejects a coverPosition that would escape the rule, keeps real positions", () => {
    expect(
      courseUpdateSchema.safeParse({ coverPosition: "center}body{display:none" }).success,
    ).toBe(false);
    expect(courseUpdateSchema.safeParse({ coverPosition: "48% 7%" }).success).toBe(true);
    expect(courseUpdateSchema.safeParse({ coverPosition: null }).success).toBe(true);
  });

  it("rejects a bgColor that is not a hex colour, keeps #rrggbb and null", () => {
    expect(courseUpdateSchema.safeParse({ bgColor: "red;}body{x" }).success).toBe(false);
    expect(courseUpdateSchema.safeParse({ bgColor: "#A1B2C3" }).success).toBe(true);
    expect(courseUpdateSchema.safeParse({ bgColor: null }).success).toBe(true);
  });
});
