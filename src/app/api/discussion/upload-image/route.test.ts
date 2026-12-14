import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  enforceRateLimit: vi.fn(),
  getLessonGate: vi.fn(),
  upload: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError, requireAuth: mocks.requireAuth };
});

vi.mock("@/lib/rate-limit", async () => {
  const actual = await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit");
  return { ...actual, enforceRateLimit: mocks.enforceRateLimit };
});

vi.mock("@/lib/course-access", () => ({
  getLessonGate: mocks.getLessonGate,
}));

vi.mock("cloudinary", () => ({
  v2: {
    config: vi.fn(),
    uploader: { upload: mocks.upload },
  },
}));

import { POST } from "./route";
import { AuthError } from "@/lib/auth";
import { RateLimitError } from "@/lib/rate-limit";

function makeReq(formDataValue?: FormData, formDataSpy?: ReturnType<typeof vi.fn>): NextRequest {
  return {
    headers: new Headers(),
    formData: formDataSpy ?? (async () => formDataValue ?? new FormData()),
  } as unknown as NextRequest;
}

function makeImageForm(lessonId?: string, fileName = "shot.png"): FormData {
  const fd = new FormData();
  if (lessonId !== undefined) fd.append("lessonId", lessonId);
  fd.append("file", new File([new Uint8Array([1, 2, 3])], fileName, { type: "image/png" }));
  return fd;
}

function gateAccess(overrides: Record<string, unknown> = {}) {
  return {
    canView: true,
    isOwnerOrAdmin: false,
    lock: { locked: false },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.enforceRateLimit.mockResolvedValue(undefined);
  mocks.upload.mockResolvedValue({
    secure_url: "https://res.cloudinary.com/demo/image/upload/v1/discussion/u-student/1-abc.png",
  });
});

describe("POST /api/discussion/upload-image", () => {
  it("returns 401 when signed out and does not call rate limiter or upload", async () => {
    mocks.requireAuth.mockRejectedValueOnce(new AuthError(401, "Unauthorized"));

    const res = await POST(makeReq(makeImageForm("lesson-1")));

    expect(res.status).toBe(401);
    expect(mocks.enforceRateLimit).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("returns 429 when rate limited and does not parse formData or upload", async () => {
    mocks.requireAuth.mockResolvedValueOnce({ id: "u-student", role: "student" });
    mocks.enforceRateLimit.mockRejectedValueOnce(new RateLimitError(60));
    const formDataSpy = vi.fn();

    const res = await POST(makeReq(undefined, formDataSpy));

    expect(res.status).toBe(429);
    expect(mocks.enforceRateLimit).toHaveBeenCalledWith("u-student", {
      name: "discussion-image",
      limit: 30,
      windowSec: 3600,
    });
    expect(formDataSpy).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("returns 400 when lessonId is missing, empty, or too long", async () => {
    mocks.requireAuth.mockResolvedValue({ id: "u-student", role: "student" });

    const resMissing = await POST(makeReq(makeImageForm(undefined)));
    expect(resMissing.status).toBe(400);

    const resEmpty = await POST(makeReq(makeImageForm("")));
    expect(resEmpty.status).toBe(400);

    const resTooLong = await POST(makeReq(makeImageForm("a".repeat(65))));
    expect(resTooLong.status).toBe(400);

    expect(mocks.getLessonGate).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("accepts a 64-char lessonId and reaches getLessonGate", async () => {
    const user = { id: "u-student", role: "student" };
    const id64 = "a".repeat(64);
    mocks.requireAuth.mockResolvedValueOnce(user);
    mocks.getLessonGate.mockResolvedValueOnce(gateAccess());

    const res = await POST(makeReq(makeImageForm(id64)));

    expect(res.status).toBe(200);
    expect(mocks.getLessonGate).toHaveBeenCalledWith(id64, user);
  });

  it("returns 404 with identical body for null gate and canView:false", async () => {
    mocks.requireAuth.mockResolvedValue({ id: "u-student", role: "student" });
    mocks.getLessonGate.mockResolvedValueOnce(null);
    const resNull = await POST(makeReq(makeImageForm("lesson-1")));
    const bodyNull = await resNull.json();

    mocks.getLessonGate.mockResolvedValueOnce(gateAccess({ canView: false }));
    const resHidden = await POST(makeReq(makeImageForm("lesson-1")));
    const bodyHidden = await resHidden.json();

    expect(resNull.status).toBe(404);
    expect(resHidden.status).toBe(404);
    expect(bodyNull).toEqual(bodyHidden);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("returns 403 for a locked module when caller is not owner or admin", async () => {
    mocks.requireAuth.mockResolvedValueOnce({ id: "u-student", role: "student" });
    mocks.getLessonGate.mockResolvedValueOnce(
      gateAccess({ canView: true, isOwnerOrAdmin: false, lock: { locked: true } }),
    );

    const res = await POST(makeReq(makeImageForm("lesson-1")));

    expect(res.status).toBe(403);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("allows locked module when caller is owner or admin", async () => {
    mocks.requireAuth.mockResolvedValueOnce({ id: "u-owner", role: "teacher" });
    mocks.getLessonGate.mockResolvedValueOnce(
      gateAccess({ canView: true, isOwnerOrAdmin: true, lock: { locked: true } }),
    );

    const res = await POST(makeReq(makeImageForm("lesson-1")));

    expect(res.status).toBe(200);
    expect(mocks.upload).toHaveBeenCalledTimes(1);
  });

  it("uploads with user-scoped folder and server-built public_id ignoring evil filename", async () => {
    const user = { id: "u-student", role: "student" };
    mocks.requireAuth.mockResolvedValueOnce(user);
    mocks.getLessonGate.mockResolvedValueOnce(gateAccess());

    const res = await POST(makeReq(makeImageForm("lesson-1", "../../courses/evil x.png")));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(mocks.getLessonGate).toHaveBeenCalledWith("lesson-1", user);
    expect(mocks.upload).toHaveBeenCalledTimes(1);
    const [, options] = mocks.upload.mock.calls[0];
    expect(options.folder).toBe("discussion/u-student");
    expect(options.overwrite).toBe(false);
    expect(options.resource_type).toBe("image");
    expect(options.public_id).not.toContain("/");
    expect(options.public_id).not.toContain("evil");
    expect(options.public_id).not.toContain("courses");
    expect(options.public_id).toMatch(/^\d+-[0-9a-f]{8}$/);
  });

  it.each([
    { label: "co-teacher", user: { id: "u-co", role: "teacher" }, isOwnerOrAdmin: true },
    { label: "owner", user: { id: "u-owner", role: "teacher" }, isOwnerOrAdmin: true },
    { label: "admin", user: { id: "u-admin", role: "admin" }, isOwnerOrAdmin: true },
  ])("allows $label to upload", async ({ user, isOwnerOrAdmin }) => {
    mocks.requireAuth.mockResolvedValueOnce(user);
    mocks.getLessonGate.mockResolvedValueOnce(gateAccess({ isOwnerOrAdmin }));

    const res = await POST(makeReq(makeImageForm("lesson-1")));

    expect(res.status).toBe(200);
    expect(mocks.upload).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ folder: `discussion/${user.id}` }),
    );
  });
});
