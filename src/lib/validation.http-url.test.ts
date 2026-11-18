import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  courseUpdateSchema,
  discussionMessageSchema,
  httpUrl,
  lessonUpdateSchema,
  mediaFields,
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
