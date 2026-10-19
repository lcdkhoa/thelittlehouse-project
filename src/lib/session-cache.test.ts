import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const { refreshUserSessions, deleteUserSessions } = vi.hoisted(() => ({
  refreshUserSessions: vi.fn(),
  deleteUserSessions: vi.fn(),
}));

vi.mock("@/lib/auth-server", () => ({
  auth: {
    $context: Promise.resolve({ internalAdapter: { refreshUserSessions, deleteUserSessions } }),
  },
}));

import { evictUserSessions, refreshUserSessionCache } from "./session-cache";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("refreshUserSessionCache", () => {
  it("looks up the user and refreshes the Better Auth session cache", async () => {
    const user = { id: "u1", email: "a@b.com", tier: "premium" };
    prismaMock.user.findUnique.mockResolvedValue(user);
    refreshUserSessions.mockResolvedValue(undefined);

    await refreshUserSessionCache("u1");

    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({ where: { id: "u1" } });
    expect(refreshUserSessions).toHaveBeenCalledWith(user);
  });

  it("no-ops when the user no longer exists", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);

    await refreshUserSessionCache("ghost");

    expect(refreshUserSessions).not.toHaveBeenCalled();
  });

  it("swallows errors from the lookup and logs instead of throwing", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.user.findUnique.mockRejectedValue(new Error("db down"));

    await expect(refreshUserSessionCache("u1")).resolves.toBeUndefined();

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("failed to refresh session cache for user u1"),
      expect.any(Error),
    );
    consoleSpy.mockRestore();
  });

  it("swallows errors from refreshUserSessions and logs instead of throwing", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.user.findUnique.mockResolvedValue({ id: "u1" });
    refreshUserSessions.mockRejectedValue(new Error("redis down"));

    await expect(refreshUserSessionCache("u1")).resolves.toBeUndefined();

    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});

describe("evictUserSessions", () => {
  it("calls deleteUserSessions on internalAdapter and deletes database sessions", async () => {
    deleteUserSessions.mockResolvedValue(undefined);
    prismaMock.session.deleteMany.mockResolvedValue({ count: 2 });

    await evictUserSessions("u1");

    expect(deleteUserSessions).toHaveBeenCalledWith("u1");
    expect(prismaMock.session.deleteMany).toHaveBeenCalledWith({ where: { userId: "u1" } });
  });

  it("swallows errors from deleteUserSessions and still deletes from database", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    deleteUserSessions.mockRejectedValue(new Error("redis fail"));
    prismaMock.session.deleteMany.mockResolvedValue({ count: 1 });

    await expect(evictUserSessions("u1")).resolves.toBeUndefined();

    expect(deleteUserSessions).toHaveBeenCalledWith("u1");
    expect(prismaMock.session.deleteMany).toHaveBeenCalledWith({ where: { userId: "u1" } });
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("adapter deleteUserSessions failed for u1"),
      expect.any(Error),
    );
    consoleSpy.mockRestore();
  });

  it("swallows errors from database deleteMany and logs", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    deleteUserSessions.mockResolvedValue(undefined);
    prismaMock.session.deleteMany.mockRejectedValue(new Error("db down"));

    await expect(evictUserSessions("u1")).resolves.toBeUndefined();

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("db deleteMany failed for u1"),
      expect.any(Error),
    );
    consoleSpy.mockRestore();
  });
});
