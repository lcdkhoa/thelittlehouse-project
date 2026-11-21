import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

/**
 * Tests for parseCourseBackupUpload — parse + validate an uploaded course
 * backup file, shared by the restore preview and commit routes. Throws
 * DomainError (mapped to 400/413/422 via handleApiError) on any problem.
 */

vi.mock("@/lib/api-helpers", () => {
  class DomainError extends Error {
    constructor(
      message: string,
      public status: number,
    ) {
      super(message);
      this.name = "DomainError";
    }
  }
  return { DomainError };
});

import { isOwnAttachmentKey, parseCourseBackupUpload } from "./course-backup-upload";
import { DomainError } from "@/lib/api-helpers";
import { BACKUP_VERSION } from "@/lib/course-backup-schema";

function validBackupJson(courseId = "c1") {
  return {
    version: BACKUP_VERSION,
    courseId,
    courseTitle: "Khóa A",
    exportedAt: new Date().toISOString(),
    modules: [],
  };
}

function validAttachment(overrides: Record<string, unknown> = {}) {
  return {
    id: "a1",
    name: "Syllabus",
    fileName: "syllabus.pdf",
    r2Key: "courses/c1/attachments/a.pdf",
    mime: "application/pdf",
    sizeBytes: 1024,
    sortOrder: 0,
    ...overrides,
  };
}

function validLesson(overrides: Record<string, unknown> = {}) {
  return {
    id: "l1",
    sectionId: null,
    title: "Lesson 1",
    type: "READING",
    sortOrder: 0,
    optional: false,
    estimatedMinutes: null,
    videoUrl: null,
    completionRule: "MANUAL",
    completionThreshold: null,
    completionEnforced: false,
    ...overrides,
  };
}

function makeReqWithFile(file: File | null): NextRequest {
  const formData = new FormData();
  if (file) formData.set("file", file);
  return {
    formData: vi.fn().mockResolvedValue(formData),
  } as unknown as NextRequest;
}

function jsonFile(content: unknown, name = "backup.json"): File {
  return new File([JSON.stringify(content)], name, { type: "application/json" });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("parseCourseBackupUpload", () => {
  it("parses a valid backup file matching the course id", async () => {
    const backup = validBackupJson("c1");
    const req = makeReqWithFile(jsonFile(backup));

    const result = await parseCourseBackupUpload(req, "c1");

    expect(result.courseId).toBe("c1");
    expect(result.version).toBe(BACKUP_VERSION);
  });

  it("throws 400 when the 'file' field is missing", async () => {
    const req = makeReqWithFile(null);

    await expect(parseCourseBackupUpload(req, "c1")).rejects.toMatchObject({
      status: 400,
    });
  });

  it("throws 400 when the uploaded file is empty", async () => {
    const empty = new File([], "empty.json", { type: "application/json" });
    const req = makeReqWithFile(empty);

    await expect(parseCourseBackupUpload(req, "c1")).rejects.toMatchObject({
      status: 400,
    });
  });

  it("throws 413 when the file exceeds the max size", async () => {
    const big = new File([new Uint8Array(31 * 1024 * 1024)], "big.json", {
      type: "application/json",
    });
    const req = makeReqWithFile(big);

    await expect(parseCourseBackupUpload(req, "c1")).rejects.toMatchObject({
      status: 413,
    });
  });

  it("throws 422 when the file is not valid JSON", async () => {
    const bad = new File(["not json {"], "bad.json", { type: "application/json" });
    const req = makeReqWithFile(bad);

    await expect(parseCourseBackupUpload(req, "c1")).rejects.toMatchObject({
      status: 422,
    });
  });

  it("throws (zod) when the JSON does not match the backup schema", async () => {
    const req = makeReqWithFile(jsonFile({ foo: "bar" }));

    await expect(parseCourseBackupUpload(req, "c1")).rejects.toThrow();
  });

  it("throws 400 (tenant isolation) when the backup's courseId differs from the target course", async () => {
    const backup = validBackupJson("other-course");
    const req = makeReqWithFile(jsonFile(backup));

    await expect(parseCourseBackupUpload(req, "c1")).rejects.toMatchObject({
      status: 400,
    });
  });

  it("rejects a backup whose course-level attachment key belongs to another course", async () => {
    const backup = {
      ...validBackupJson("c1"),
      courseAttachments: [validAttachment({ r2Key: "courses/OTHER/attachments/x.pdf" })],
    };
    const req = makeReqWithFile(jsonFile(backup));

    await expect(parseCourseBackupUpload(req, "c1")).rejects.toMatchObject({
      status: 400,
      message: "This backup file belongs to a different course",
    });
  });

  it("rejects a lesson-level attachment key that traverses out of the course prefix", async () => {
    const backup = {
      ...validBackupJson("c1"),
      modules: [
        {
          id: "m1",
          title: "Module 1",
          summary: null,
          sortOrder: 0,
          passwordHash: null,
          availableFrom: null,
          availableUntil: null,
          sections: [],
          lessons: [
            validLesson({
              attachments: [validAttachment({ r2Key: "courses/c1/attachments/../lessons/l.json" })],
            }),
          ],
        },
      ],
    };
    const req = makeReqWithFile(jsonFile(backup));

    await expect(parseCourseBackupUpload(req, "c1")).rejects.toMatchObject({
      status: 400,
      message: "This backup file belongs to a different course",
    });
  });

  it("accepts a backup whose lesson-level attachment key belongs to its own course", async () => {
    const backup = {
      ...validBackupJson("c1"),
      modules: [
        {
          id: "m1",
          title: "Module 1",
          summary: null,
          sortOrder: 0,
          passwordHash: null,
          availableFrom: null,
          availableUntil: null,
          sections: [],
          lessons: [
            validLesson({
              attachments: [validAttachment({ r2Key: "courses/c1/attachments/ok.pdf" })],
            }),
          ],
        },
      ],
    };
    const req = makeReqWithFile(jsonFile(backup));

    const result = await parseCourseBackupUpload(req, "c1");

    expect(result.modules[0]?.lessons[0]?.attachments?.[0]?.r2Key).toBe(
      "courses/c1/attachments/ok.pdf",
    );
  });

  it("accepts a backup whose attachment keys belong to its own course", async () => {
    const backup = {
      ...validBackupJson("c1"),
      courseAttachments: [validAttachment({ r2Key: "courses/c1/attachments/a.pdf" })],
    };
    const req = makeReqWithFile(jsonFile(backup));

    const result = await parseCourseBackupUpload(req, "c1");

    expect(result.courseAttachments?.[0]?.r2Key).toBe("courses/c1/attachments/a.pdf");
  });

  it("DomainError carries the message through", async () => {
    const req = makeReqWithFile(null);
    try {
      await parseCourseBackupUpload(req, "c1");
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as InstanceType<typeof DomainError>).message).toBe("Missing 'file' field");
    }
  });
});

describe("isOwnAttachmentKey", () => {
  it("accepts a key under its own course's attachments prefix", () => {
    expect(isOwnAttachmentKey("c1", "courses/c1/attachments/a.pdf")).toBe(true);
  });

  it("rejects a key from another course's attachments prefix", () => {
    expect(isOwnAttachmentKey("c1", "courses/OTHER/attachments/x.pdf")).toBe(false);
  });

  it("rejects path traversal", () => {
    expect(isOwnAttachmentKey("c1", "courses/c1/attachments/../lessons/l.json")).toBe(false);
  });

  it("rejects backslashes", () => {
    expect(isOwnAttachmentKey("c1", "courses/c1/attachments/a\\b.pdf")).toBe(false);
  });
});
