import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { notFoundMock, getCurrentUserMock } = vi.hoisted(() => ({
  notFoundMock: vi.fn((): never => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  getCurrentUserMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: notFoundMock,
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: getCurrentUserMock,
}));

import { isAdminPageViewer, requireAdminPage } from "./admin-page-guard";

const admin = {
  id: "admin-1",
  email: "a@x.dev",
  role: "admin",
  tier: "free",
  tierExpiresAt: null,
  themePreset: null,
  patternIntensity: null,
  roleChosenAt: null,
};

const student = { ...admin, id: "student-1", role: "student" };
const teacher = { ...admin, id: "teacher-1", role: "teacher" };

describe("requireAdminPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notFoundMock.mockImplementation((): never => {
      throw new Error("NEXT_NOT_FOUND");
    });
  });

  it("rejects when there is no signed-in user", async () => {
    getCurrentUserMock.mockResolvedValue(null);

    await expect(requireAdminPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalled();
  });

  it("rejects a student", async () => {
    getCurrentUserMock.mockResolvedValue(student);

    await expect(requireAdminPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalled();
  });

  it("rejects a teacher", async () => {
    getCurrentUserMock.mockResolvedValue(teacher);

    await expect(requireAdminPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalled();
  });

  it("resolves the admin user without calling notFound", async () => {
    getCurrentUserMock.mockResolvedValue(admin);

    await expect(requireAdminPage()).resolves.toBe(admin);
    expect(notFoundMock).not.toHaveBeenCalled();
  });
});

describe("isAdminPageViewer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns false when there is no signed-in user", async () => {
    getCurrentUserMock.mockResolvedValue(null);
    await expect(isAdminPageViewer()).resolves.toBe(false);
    expect(notFoundMock).not.toHaveBeenCalled();
  });

  it("returns false for a student", async () => {
    getCurrentUserMock.mockResolvedValue(student);
    await expect(isAdminPageViewer()).resolves.toBe(false);
    expect(notFoundMock).not.toHaveBeenCalled();
  });

  it("returns false for a teacher", async () => {
    getCurrentUserMock.mockResolvedValue(teacher);
    await expect(isAdminPageViewer()).resolves.toBe(false);
    expect(notFoundMock).not.toHaveBeenCalled();
  });

  it("returns true for an admin without calling notFound", async () => {
    getCurrentUserMock.mockResolvedValue(admin);
    await expect(isAdminPageViewer()).resolves.toBe(true);
    expect(notFoundMock).not.toHaveBeenCalled();
  });
});
