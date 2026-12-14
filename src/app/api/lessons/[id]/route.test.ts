import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * API-route tests for /api/lessons/[id] (GET/PATCH/DELETE) with a mocked data,
 * auth, gating and R2 layer. Drives the handlers directly with a fake
 * NextRequest and asserts on the JSON envelope + HTTP status.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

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
  const getAuthContext = vi.fn();
  const requireAuth = vi.fn(async (req) => {
    const ctx = await getAuthContext(req);
    if (!ctx?.user) throw new AuthError(401, "Authentication required");
    return ctx.user;
  });
  return {
    AuthError,
    getAuthContext,
    requireAuth,
    requirePermission: vi.fn(),
  };
});

vi.mock("@/lib/course-access", () => ({
  getLessonGate: vi.fn(),
  getLessonContext: vi.fn(),
}));

vi.mock("@/lib/entitlements", () => ({
  requireFeatureForTier: vi.fn(),
  requireWithinForTier: vi.fn(),
}));

vi.mock("@/utils/lesson-content", () => ({ deleteLessonContent: vi.fn() }));

// The file-level transcript lookup is server-only + hits Prisma; mock it so each
// test states plainly what the audio ASSET carries (D-251).
vi.mock("@/lib/audio-transcript-server", () => ({ loadAssetTranscripts: vi.fn() }));

vi.mock("@/utils/bunny-stream", () => ({ deleteBunnyVideo: vi.fn() }));
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

import { DELETE, GET, PATCH } from "./route";
import { AuthError, getAuthContext, requirePermission } from "@/lib/auth";
import { recordCourseEdit } from "@/lib/course-edit-log";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { requireFeatureForTier, requireWithinForTier } from "@/lib/entitlements";
import { FeatureError } from "@/lib/entitlements-core";
import { FEATURES } from "@/configs/features";
import { deleteLessonContent } from "@/utils/lesson-content";
import { deleteBunnyVideo } from "@/utils/bunny-stream";
import { loadAssetTranscripts } from "@/lib/audio-transcript-server";
import { enforceRateLimit } from "@/lib/rate-limit";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedGetLessonContext = vi.mocked(getLessonContext);
const mockedRequireWithinForTier = vi.mocked(requireWithinForTier);
const mockedDeleteLessonContent = vi.mocked(deleteLessonContent);
const mockedEnforceRateLimit = vi.mocked(enforceRateLimit);

const mockedDeleteBunnyVideo = vi.mocked(deleteBunnyVideo);
const mockedLoadAssetTranscripts = vi.mocked(loadAssetTranscripts);

function makeReq(body?: unknown, search = ""): NextRequest {
  const url = `http://localhost/api/lessons/l1${search}`;
  return {
    headers: new Headers(),
    nextUrl: new URL(url),
    json: async () => body,
  } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "l1" }) };

function openGate(over: Record<string, unknown> = {}) {
  return {
    courseId: "c1",
    ownerId: "u-owner",
    canView: true,
    isOwnerOrAdmin: false,
    lock: { locked: false },
    type: "READING",
    completionRule: "MANUAL",
    ...over,
  } as never;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
  // Default: the audio FILE carries no transcript (D-251).
  mockedLoadAssetTranscripts.mockResolvedValue(new Map());
});

describe("GET /api/lessons/[id]", () => {
  it("không phiên + ?share=<token hợp lệ> ⇒ 401, body không có dữ liệu bài", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: true }));
    prismaMock.lesson.findUnique.mockResolvedValue({ id: "l1", videoUrl: "https://v/1" });

    const res = await GET(makeReq(undefined, "?share=valid-share"), params);
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.data).toBeUndefined();
  });

  it("học sinh ghi danh: 200 như cũ, không gọi rate limit khách", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-stu", role: "student" },
    } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: true }));
    prismaMock.lesson.findUnique.mockResolvedValue({ id: "l1", videoUrl: "https://v/1" });

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(200);
    expect(mockedEnforceRateLimit).not.toHaveBeenCalled();
  });

  it("returns lesson metadata with videoUrl when the module is unlocked", async () => {
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.lesson.findUnique.mockResolvedValue({ id: "l1", videoUrl: "https://v/1" });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    // audioTranscript is always present for an unlocked lesson (null = none), so
    // the client can tell "no transcript" from "withheld" (D-251).
    expect(body).toEqual({
      success: true,
      data: { id: "l1", videoUrl: "https://v/1", audioTranscript: null, hasPassword: false },
    });
  });

  it("withholds videoUrl when the module is locked", async () => {
    mockedGetLessonGate.mockResolvedValue(openGate({ lock: { locked: true } }));
    prismaMock.lesson.findUnique.mockResolvedValue({ id: "l1", videoUrl: "https://v/1" });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.videoUrl).toBeNull();
  });

  it("withholds bunnyVideoId too when the lesson is locked (BR-10)", async () => {
    mockedGetLessonGate.mockResolvedValue(openGate({ lock: { locked: true } }));
    prismaMock.lesson.findUnique.mockResolvedValue({ id: "l1", bunnyVideoId: "bunny-1" });

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.bunnyVideoId).toBeNull();
  });

  it("returns 404 when the viewer cannot see the lesson", async () => {
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: false }));

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
    expect(prismaMock.lesson.findUnique).not.toHaveBeenCalled();
  });

  it("returns 404 when the gate resolves to null (no lesson)", async () => {
    mockedGetLessonGate.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });
});

describe("PATCH /api/lessons/[id]", () => {
  it("updates a lesson and returns 200", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", title: "New" });

    const res = await PATCH(makeReq({ title: "New" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { id: "l1", title: "New", hasPassword: false } });
    expect(mockedRequirePermission).toHaveBeenCalledWith(expect.anything(), "update", "lesson", {
      courseId: "c1",
    });
  });

  // The parsed body goes straight into `prisma.lesson.update`, so anything the
  // schema invents is written. `lessonUpdateSchema` used to carry the create
  // defaults through `.partial()` (D-279), which made a title-only PATCH from
  // any caller rewrite `type` to READING — silently turning a VIDEO lesson into
  // a reading one — and `optional` back to false.
  it("writes only the fields the caller sent, leaving type and optional untouched", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", type: "VIDEO", title: "New" });

    await PATCH(makeReq({ title: "New" }), params);

    expect(prismaMock.lesson.update.mock.calls[0][0].data).toEqual({ title: "New" });
  });

  it("deletes the previous Bunny video when bunnyVideoId is replaced", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findUnique.mockResolvedValue({ bunnyVideoId: "old" });
    prismaMock.lesson.count.mockResolvedValue(0);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", bunnyVideoId: "new" });

    const res = await PATCH(
      makeReq({ bunnyVideoId: "new", videoUrl: "https://v/new.m3u8" }),
      params,
    );

    expect(res.status).toBe(200);
    expect(mockedDeleteBunnyVideo).toHaveBeenCalledWith("old");
  });

  it("does not delete the replaced Bunny video when another lesson still references it", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findUnique.mockResolvedValue({ bunnyVideoId: "old" });
    prismaMock.lesson.count.mockResolvedValue(1);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", bunnyVideoId: "new" });

    const res = await PATCH(
      makeReq({ bunnyVideoId: "new", videoUrl: "https://v/new.m3u8" }),
      params,
    );

    expect(res.status).toBe(200);
    expect(mockedDeleteBunnyVideo).not.toHaveBeenCalled();
  });

  it("does not delete the Bunny video on a PATCH that omits bunnyVideoId", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findUnique.mockResolvedValue({ bunnyVideoId: "old" });
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", title: "New" });

    await PATCH(makeReq({ title: "New" }), params);

    expect(mockedDeleteBunnyVideo).not.toHaveBeenCalled();
  });

  it("does not delete the Bunny video when the lesson type switches away from VIDEO", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findUnique.mockResolvedValue({ bunnyVideoId: "old" });
    prismaMock.lesson.count.mockResolvedValue(0);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", type: "READING" });

    // Switching type is not "the teacher replaced the video" — the upload stays
    // on Bunny so switching back restores it (D-199).
    const res = await PATCH(makeReq({ type: "READING", bunnyVideoId: null }), params);

    expect(res.status).toBe(200);
    expect(mockedDeleteBunnyVideo).not.toHaveBeenCalled();
  });

  it("refuses to un-enforce completion while the quiz is required (400)", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.quiz.findUnique.mockResolvedValue({ required: true });

    const res = await PATCH(makeReq({ completionEnforced: false }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(prismaMock.lesson.update).not.toHaveBeenCalled();
  });

  it("returns 400 on an invalid body (zod)", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);

    const res = await PATCH(makeReq({ title: "" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.lesson.update).not.toHaveBeenCalled();
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await PATCH(makeReq({ title: "New" }), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body).toEqual({ success: false, error: "Forbidden" });
  });

  it("returns 404 when the lesson context is missing", async () => {
    mockedGetLessonContext.mockResolvedValue(null);

    const res = await PATCH(makeReq({ title: "New" }), params);
    expect(res.status).toBe(404);
  });
});

describe("DELETE /api/lessons/[id]", () => {
  it("deletes the lesson + its R2 body and returns fileDeleted:true", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.delete.mockResolvedValue({ id: "l1" });
    mockedDeleteLessonContent.mockResolvedValue(undefined);

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { id: "l1", fileDeleted: true } });
    expect(mockedDeleteLessonContent).toHaveBeenCalledWith("c1", "l1");
  });

  it("deletes the Bunny video on lesson delete when no other lesson references it", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findUnique.mockResolvedValue({ bunnyVideoId: "solo" });
    prismaMock.lesson.count.mockResolvedValue(0);
    prismaMock.lesson.delete.mockResolvedValue({ id: "l1" });
    mockedDeleteLessonContent.mockResolvedValue(undefined);

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(200);
    expect(mockedDeleteBunnyVideo).toHaveBeenCalledWith("solo");
  });

  it("does NOT delete a Bunny video still referenced by another lesson (delete path)", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findUnique.mockResolvedValue({ bunnyVideoId: "shared" });
    prismaMock.lesson.count.mockResolvedValue(1);
    prismaMock.lesson.delete.mockResolvedValue({ id: "l1" });
    mockedDeleteLessonContent.mockResolvedValue(undefined);

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(200);
    expect(mockedDeleteBunnyVideo).not.toHaveBeenCalled();
  });

  it("still succeeds with fileDeleted:false when the R2 delete throws", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.delete.mockResolvedValue({ id: "l1" });
    mockedDeleteLessonContent.mockRejectedValue(new Error("R2 down"));

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.fileDeleted).toBe(false);
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(403);
    expect(prismaMock.lesson.delete).not.toHaveBeenCalled();
  });
});

// D-251: a lesson transcript must follow the SAME lock rule as the audio itself —
// otherwise it is a back door into a locked module's content.
describe("GET /api/lessons/[id] — audio transcript (D-251)", () => {
  const audioLesson = (override: string | null) => ({
    id: "l1",
    type: "AUDIO",
    audioUrl: "https://cdn.example/lesson.mp3",
    audioTranscript: override,
  });

  it("returns the lesson override when present", async () => {
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.lesson.findUnique.mockResolvedValue(audioLesson("Mine"));
    mockedLoadAssetTranscripts.mockResolvedValue(
      new Map([["https://cdn.example/lesson.mp3", "From the file"]]),
    );

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.audioTranscript).toBe("Mine");
  });

  it("falls back to the asset transcript", async () => {
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.lesson.findUnique.mockResolvedValue(audioLesson(null));
    mockedLoadAssetTranscripts.mockResolvedValue(
      new Map([["https://cdn.example/lesson.mp3", "From the file"]]),
    );

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.audioTranscript).toBe("From the file");
  });

  it("withholds the transcript when the module is locked for a non-owner", async () => {
    mockedGetLessonGate.mockResolvedValue(openGate({ lock: { locked: true } }));
    prismaMock.lesson.findUnique.mockResolvedValue(audioLesson("Mine"));

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.audioTranscript).toBeNull();
    expect(body.data.audioUrl).toBeNull();
    expect(JSON.stringify(body)).not.toContain("Mine");
    // …and no pointless asset lookup is issued for a locked lesson either.
    expect(mockedLoadAssetTranscripts).not.toHaveBeenCalled();
  });

  it("still serves it to the owner, whose gate reports the module unlocked", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-owner", role: "teacher" } } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ isOwnerOrAdmin: true }));
    prismaMock.lesson.findUnique.mockResolvedValue(audioLesson("Mine"));

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.audioTranscript).toBe("Mine");
  });
});

describe("khoá truy cập của bài (D-410)", () => {
  it("GET: không bao giờ trả passwordHash, có hasPassword", async () => {
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.lesson.findUnique.mockResolvedValue({
      id: "l1",
      videoUrl: null,
      audioUrl: null,
      audioTranscript: null,
      passwordHash: "salt:hash",
    });
    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).not.toHaveProperty("passwordHash");
    expect(body.data.hasPassword).toBe(true);
  });

  it("PATCH đặt mật khẩu: gác trên tier chủ khoá, lưu hash, không trả hash", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.update.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({
        id: "l1",
        type: "READING",
        ...data,
      }),
    );
    const res = await PATCH(makeReq({ password: "pw" }), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(vi.mocked(requireFeatureForTier)).toHaveBeenCalledWith("premium", "module_access_lock", {
      isAdmin: false,
    });
    expect(typeof prismaMock.lesson.update.mock.calls[0][0].data.passwordHash).toBe("string");
    expect(body.data).not.toHaveProperty("passwordHash");
    expect(body.data.hasPassword).toBe(true);
  });

  it("PATCH đặt khoá trên khoá chủ free: admin ⇒ 200 + ghi; owner / co-teacher ⇒ 403 FEATURE_LOCKED", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "free" } as never);
    vi.mocked(requireFeatureForTier).mockImplementation(async (tier, _key, opts) => {
      if (tier === "free" && !opts?.isAdmin) {
        throw new FeatureError(FEATURES.MODULE_ACCESS_LOCK, "premium");
      }
    });
    prismaMock.lesson.update.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({
        id: "l1",
        type: "READING",
        ...data,
      }),
    );

    mockedRequirePermission.mockResolvedValue({ user: { id: "a1", role: "admin" } } as never);
    const adminRes = await PATCH(makeReq({ password: "pw" }), params);
    expect(adminRes.status).toBe(200);
    expect(prismaMock.lesson.update).toHaveBeenCalledTimes(1);

    for (const user of [
      { id: "u-owner", role: "teacher" },
      { id: "u-co", role: "teacher" },
    ]) {
      mockedRequirePermission.mockResolvedValue({ user } as never);
      const res = await PATCH(makeReq({ password: "pw" }), params);
      const body = await res.json();
      expect(res.status).toBe(403);
      expect(body.code).toBe("FEATURE_LOCKED");
    }
    expect(prismaMock.lesson.update).toHaveBeenCalledTimes(1);
  });

  it("PATCH chỉ đổi tiêu đề: không gác, data không chứa trường khoá", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "free" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", type: "READING", title: "x" });
    const res = await PATCH(makeReq({ title: "x" }), params);
    expect(res.status).toBe(200);
    expect(vi.mocked(requireFeatureForTier)).not.toHaveBeenCalled();
    expect(prismaMock.lesson.update.mock.calls[0][0].data).toEqual({ title: "x" });
  });

  it("PATCH gỡ mật khẩu khi chủ đã hạ gói ⇒ được, không gác", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "free" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", type: "READING", passwordHash: null });
    const res = await PATCH(makeReq({ password: null }), params);
    expect(res.status).toBe(200);
    expect(vi.mocked(requireFeatureForTier)).not.toHaveBeenCalled();
    expect(prismaMock.lesson.update.mock.calls[0][0].data).toEqual({ passwordHash: null });
  });

  it("PATCH cửa sổ lịch đảo ngược ⇒ 400, không ghi", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    const res = await PATCH(
      makeReq({ availableFrom: "2026-10-10T00:00:00Z", availableUntil: "2026-10-01T00:00:00Z" }),
      params,
    );
    expect(res.status).toBe(400);
    expect(prismaMock.lesson.update).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/lessons/[id] — section phải thuộc chính module đó (H6.1)", () => {
  it("PATCH rejects a sectionId of a foreign course with 400 and does not update", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", moduleId: "m1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.section.findUnique.mockResolvedValue({ moduleId: "m2" });

    const res = await PATCH(makeReq({ sectionId: "s-foreign" }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.field).toBe("sectionId");
    expect(prismaMock.lesson.update).not.toHaveBeenCalled();
  });

  it("PATCH with sectionId null is allowed (ungroup)", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", moduleId: "m1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", sectionId: null });

    const res = await PATCH(makeReq({ sectionId: null }), params);

    expect(res.status).toBe(200);
    expect(prismaMock.section.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.lesson.update).toHaveBeenCalled();
  });

  it("PATCH without sectionId does not look up sections", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", moduleId: "m1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", title: "New" });

    await PATCH(makeReq({ title: "New" }), params);

    expect(prismaMock.section.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.lesson.update).toHaveBeenCalled();
  });
});

describe("PATCH /api/lessons/[id] — trường tuỳ biến bài thảo luận (§7)", () => {
  const fields = [
    { id: "f1", label: "Câu 1", kind: "TEXT" },
    { id: "f2", label: "Điểm", kind: "NUMBER" },
  ];

  it("đặt discussionFields cho bài DISCUSSION ⇒ lưu mảng", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findUnique.mockResolvedValue({ type: "DISCUSSION", discussionFields: null });
    prismaMock.discussionMessage.findMany.mockResolvedValue([]);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", type: "DISCUSSION" });

    const res = await PATCH(makeReq({ discussionFields: fields }), params);

    expect(res.status).toBe(200);
    expect(prismaMock.lesson.update.mock.calls[0][0].data).toEqual({ discussionFields: fields });
  });

  it("PATCH đổi type sang DISCUSSION cùng lúc khai ô ⇒ 200 và lưu discussionFields", async () => {
    const summaryFields = [{ id: "a", label: "Tóm tắt", kind: "TEXT" }];
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findUnique.mockResolvedValue({ type: "READING", discussionFields: null });
    prismaMock.discussionMessage.findMany.mockResolvedValue([]);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", type: "DISCUSSION" });

    const res = await PATCH(
      makeReq({ type: "DISCUSSION", discussionFields: summaryFields }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.lesson.update.mock.calls[0][0].data).toMatchObject({
      type: "DISCUSSION",
      discussionFields: summaryFields,
    });
  });

  it("PATCH đổi type sang VIDEO kèm discussionFields trên bài đang là DISCUSSION ⇒ 400 field discussionFields", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findUnique.mockResolvedValue({
      type: "DISCUSSION",
      discussionFields: fields,
    });

    const res = await PATCH(makeReq({ type: "VIDEO", discussionFields: fields }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.field).toBe("discussionFields");
    expect(prismaMock.lesson.update).not.toHaveBeenCalled();
  });

  it("[] hoặc null ⇒ lưu Prisma.JsonNull", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findUnique.mockResolvedValue({
      type: "DISCUSSION",
      discussionFields: fields,
    });
    prismaMock.discussionMessage.findMany.mockResolvedValue([]);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", type: "DISCUSSION" });

    const res = await PATCH(makeReq({ discussionFields: [] }), params);

    expect(res.status).toBe(200);
    expect(prismaMock.lesson.update.mock.calls[0][0].data.discussionFields).toBe(Prisma.JsonNull);
  });

  it("bài VIDEO ⇒ 400 field discussionFields", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findUnique.mockResolvedValue({ type: "VIDEO", discussionFields: null });

    const res = await PATCH(makeReq({ discussionFields: fields }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.field).toBe("discussionFields");
    expect(prismaMock.lesson.update).not.toHaveBeenCalled();
  });

  it("xoá ô đã có câu trả lời ⇒ 409, không gọi update", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findUnique.mockResolvedValue({
      type: "DISCUSSION",
      discussionFields: fields,
    });
    prismaMock.discussionMessage.findMany.mockResolvedValue([{ fields: { f2: 8 } }]);

    const res = await PATCH(makeReq({ discussionFields: [fields[0]] }), params);
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.field).toBe("discussionFields");
    expect(prismaMock.lesson.update).not.toHaveBeenCalled();
  });

  it("đổi nhãn (cùng id) ⇒ 200", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findUnique.mockResolvedValue({
      type: "DISCUSSION",
      discussionFields: fields,
    });
    prismaMock.discussionMessage.findMany.mockResolvedValue([{ fields: { f1: "An" } }]);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", type: "DISCUSSION" });

    const res = await PATCH(
      makeReq({
        discussionFields: [
          { id: "f1", label: "Câu 1 (mới)", kind: "TEXT" },
          { id: "f2", label: "Điểm", kind: "NUMBER" },
        ],
      }),
      params,
    );

    expect(res.status).toBe(200);
  });

  it("xoá ô chưa ai trả lời ⇒ 200", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findUnique.mockResolvedValue({
      type: "DISCUSSION",
      discussionFields: fields,
    });
    prismaMock.discussionMessage.findMany.mockResolvedValue([{ fields: { f1: "An" } }]);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", type: "DISCUSSION" });

    const res = await PATCH(makeReq({ discussionFields: [fields[0]] }), params);

    expect(res.status).toBe(200);
    expect(prismaMock.lesson.update).toHaveBeenCalled();
  });

  it("PATCH không có discussionFields ⇒ không đọc discussionMessage", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", title: "New" });

    await PATCH(makeReq({ title: "New" }), params);

    expect(prismaMock.discussionMessage.findMany).not.toHaveBeenCalled();
    expect(prismaMock.lesson.findUnique).not.toHaveBeenCalledWith(
      expect.objectContaining({ select: expect.objectContaining({ discussionFields: true }) }),
    );
  });
});

describe("course edit log on /api/lessons/[id]", () => {
  const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

  it("PATCH records UPDATE LESSON with lessonId", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.lesson.findUnique.mockResolvedValue({ title: "Old" } as never);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", title: "New" });

    const res = await PATCH(makeReq({ title: "New" }), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-t", impersonatedBy: null },
      targetType: "LESSON",
      targetId: "l1",
      targetLabel: "New",
      action: "UPDATE",
      fields: ["title"],
      lessonId: "l1",
    });
  });

  it("lessons/[id] PATCH { sortOrder: 3 } logs REORDER on the course, not the lesson", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.course.findUnique.mockResolvedValue({ title: "Khóa 1" } as never);
    prismaMock.lesson.update.mockResolvedValue({ id: "l1", title: "L1" });

    const res = await PATCH(makeReq({ sortOrder: 3 }), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-t", impersonatedBy: null },
      targetType: "COURSE",
      targetId: "c1",
      targetLabel: expect.any(Function),
      action: "REORDER",
      fields: [],
    });
    const labelFn = mockedRecordCourseEdit.mock.calls[0][0].targetLabel as () => Promise<unknown>;
    await expect(labelFn()).resolves.toBe("Khóa 1");
    expect(mockedRecordCourseEdit.mock.calls[0][0].lessonId).toBeUndefined();
  });

  it("DELETE records DELETE LESSON without lessonId and with title read before delete", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.lesson.findUnique.mockResolvedValue({
      title: "Bài Xoá",
      bunnyVideoId: null,
    } as never);
    prismaMock.lesson.delete.mockResolvedValue({ id: "l1" });

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-t", impersonatedBy: null },
      targetType: "LESSON",
      targetId: "l1",
      targetLabel: "Bài Xoá",
      action: "DELETE",
    });
    expect(mockedRecordCourseEdit.mock.calls[0][0].lessonId).toBeUndefined();
  });

  it("DISCUSSION identical save with discussionFields: [] vs DB null logs nothing", async () => {
    mockedGetLessonContext.mockResolvedValue({
      courseId: "c1",
      moduleId: "m1",
      ownerTier: "free",
    } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    const dbRow = {
      id: "l1",
      title: "Thảo luận 1",
      type: "DISCUSSION",
      optional: false,
      estimatedMinutes: 10,
      sectionId: null,
      completionRule: "MANUAL",
      completionThreshold: null,
      completionEnforced: false,
      discussionFields: null,
      availableFrom: null,
      availableUntil: null,
      passwordHash: null,
    };
    prismaMock.lesson.findUnique.mockResolvedValue(dbRow as never);
    prismaMock.discussionMessage.findMany.mockResolvedValue([]);
    prismaMock.lesson.update.mockResolvedValue(dbRow as never);

    const res = await PATCH(
      makeReq({
        title: "Thảo luận 1",
        type: "DISCUSSION",
        optional: false,
        estimatedMinutes: 10,
        sectionId: null,
        completionRule: "MANUAL",
        completionThreshold: null,
        completionEnforced: false,
        discussionFields: [],
        availableFrom: null,
        availableUntil: null,
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).not.toHaveBeenCalled();
  });
});

// ─── #51: Assignment cap on PATCH when turning a lesson into ASSIGNMENT ───────
describe("PATCH /api/lessons/[id] — assignment cap (#51)", () => {
  const baseUpdated = {
    id: "l1",
    title: "HW",
    type: "ASSIGNMENT",
    optional: false,
    estimatedMinutes: 10,
    sectionId: null,
    completionRule: "MANUAL",
    completionThreshold: null,
    completionEnforced: false,
    discussionFields: null,
    availableFrom: null,
    availableUntil: null,
    passwordHash: null,
  };

  beforeEach(() => {
    mockedGetLessonContext.mockResolvedValue({
      courseId: "c1",
      moduleId: "m1",
      ownerTier: "free",
    } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-owner", role: "teacher", impersonatedBy: null },
    } as never);
  });

  it("owner, READING -> ASSIGNMENT at the cap => 403 FEATURE_LOCKED, lesson not updated, no Assignment row", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue({ type: "READING" } as never);
    prismaMock.lesson.count.mockResolvedValue(2);
    mockedRequireWithinForTier.mockRejectedValue(
      new FeatureError(FEATURES.MAX_ASSIGNMENTS_PER_COURSE, "premium", { limit: 2, current: 2 }),
    );

    const res = await PATCH(makeReq({ type: "ASSIGNMENT" }), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.code).toBe("FEATURE_LOCKED");
    expect(prismaMock.lesson.count).toHaveBeenCalledWith({
      where: { module: { courseId: "c1" }, type: "ASSIGNMENT" },
    });
    expect(mockedRequireWithinForTier).toHaveBeenCalledWith(
      "free",
      FEATURES.MAX_ASSIGNMENTS_PER_COURSE,
      2,
      { isAdmin: false },
    );
    expect(prismaMock.lesson.update).not.toHaveBeenCalled();
    expect(prismaMock.assignment.upsert).not.toHaveBeenCalled();
  });

  it("under the cap => 200 and Assignment upserted", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue({ type: "READING" } as never);
    prismaMock.lesson.count.mockResolvedValue(1);
    mockedRequireWithinForTier.mockResolvedValue(undefined);
    prismaMock.lesson.update.mockResolvedValue(baseUpdated as never);
    prismaMock.assignment.upsert.mockResolvedValue({ id: "a1", lessonId: "l1" } as never);

    const res = await PATCH(makeReq({ type: "ASSIGNMENT" }), params);

    expect(res.status).toBe(200);
    expect(mockedRequireWithinForTier).toHaveBeenCalledWith(
      "free",
      FEATURES.MAX_ASSIGNMENTS_PER_COURSE,
      1,
      { isAdmin: false },
    );
    expect(prismaMock.lesson.update).toHaveBeenCalled();
    expect(prismaMock.assignment.upsert).toHaveBeenCalledWith({
      where: { lessonId: "l1" },
      update: {},
      create: { lessonId: "l1" },
    });
  });

  it("ASSIGNMENT -> ASSIGNMENT at the cap => 200 (not counted against itself)", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue({ type: "ASSIGNMENT" } as never);
    prismaMock.lesson.update.mockResolvedValue(baseUpdated as never);
    prismaMock.assignment.upsert.mockResolvedValue({ id: "a1", lessonId: "l1" } as never);

    const res = await PATCH(makeReq({ type: "ASSIGNMENT" }), params);

    expect(res.status).toBe(200);
    expect(mockedRequireWithinForTier).not.toHaveBeenCalled();
    expect(prismaMock.lesson.update).toHaveBeenCalled();
  });

  it("ACCEPTED co-teacher on a course whose owner tier is at the cap => 403 (owner tier wins)", async () => {
    mockedGetLessonContext.mockResolvedValue({
      courseId: "c1",
      moduleId: "m1",
      ownerTier: "free",
    } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-coteacher", role: "teacher", tier: "ultra", impersonatedBy: null },
    } as never);
    prismaMock.lesson.findUnique.mockResolvedValue({ type: "READING" } as never);
    prismaMock.lesson.count.mockResolvedValue(2);
    mockedRequireWithinForTier.mockRejectedValue(
      new FeatureError(FEATURES.MAX_ASSIGNMENTS_PER_COURSE, "premium", { limit: 2, current: 2 }),
    );

    const res = await PATCH(makeReq({ type: "ASSIGNMENT" }), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.code).toBe("FEATURE_LOCKED");
    expect(prismaMock.lesson.count).toHaveBeenCalledWith({
      where: { module: { courseId: "c1" }, type: "ASSIGNMENT" },
    });
    expect(mockedRequireWithinForTier).toHaveBeenCalledWith(
      "free",
      FEATURES.MAX_ASSIGNMENTS_PER_COURSE,
      2,
      { isAdmin: false },
    );
    expect(prismaMock.lesson.update).not.toHaveBeenCalled();
  });

  it("admin on a free-tier owner at the cap => 200 and Assignment upserted", async () => {
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-admin", role: "admin", tier: "free", impersonatedBy: null },
    } as never);
    mockedRequireWithinForTier.mockImplementation(async (tier, feature, current, opts) => {
      if (tier === "free" && current >= 2 && !opts?.isAdmin) {
        throw new FeatureError(feature, "premium", { limit: 2, current });
      }
    });
    prismaMock.lesson.findUnique.mockResolvedValue({ type: "READING" } as never);
    prismaMock.lesson.count.mockResolvedValue(2);
    prismaMock.lesson.update.mockResolvedValue(baseUpdated as never);
    prismaMock.assignment.upsert.mockResolvedValue({ id: "a1", lessonId: "l1" } as never);

    const res = await PATCH(makeReq({ type: "ASSIGNMENT" }), params);

    expect(res.status).toBe(200);
    expect(mockedRequireWithinForTier).toHaveBeenCalledWith(
      "free",
      FEATURES.MAX_ASSIGNMENTS_PER_COURSE,
      2,
      { isAdmin: true },
    );
    expect(prismaMock.lesson.update).toHaveBeenCalled();
  });

  it("PATCH with no type at the cap => 200 (not counted)", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue({ title: "Old" } as never);
    prismaMock.lesson.update.mockResolvedValue({ ...baseUpdated, type: "READING" } as never);

    const res = await PATCH(makeReq({ title: "New" }), params);

    expect(res.status).toBe(200);
    expect(mockedRequireWithinForTier).not.toHaveBeenCalled();
    expect(prismaMock.lesson.update).toHaveBeenCalled();
  });
});
